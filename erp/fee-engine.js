export function calculateFeeTotals({ charges = [], payments = [], discounts = [], admissionNo = null } = {}) {
  const scopedCharges = charges.filter(x => admissionNo == null || String(x.admissionNo ?? "") === String(admissionNo));
  const scopedPayments = payments.filter(x => (admissionNo == null || String(x.admissionNo ?? "") === String(admissionNo)) && !["Reversed","Cancelled","Pending"].includes(String(x.status ?? "")));
  const scopedDiscounts = discounts.filter(x => (admissionNo == null || String(x.admissionNo ?? "") === String(admissionNo)) && !["Rejected","Expired","Pending","Cancelled"].includes(String(x.status ?? "")));
  const due = money(scopedCharges.reduce((sum, x) => sum + Math.max(0, finite(x.amount)), 0));
  const paid = money(scopedPayments.reduce((sum, x) => sum + Math.max(0, finite(x.amount)), 0));
  let discount = 0;
  for (const item of scopedDiscounts) {
    const eligibleRows = scopedCharges
      .filter(c => !item.period || String(c.period ?? "") === String(item.period))
      .filter(c => !item.feeHead || String(c.feeHead ?? "").toLowerCase().includes(String(item.feeHead).toLowerCase()))
      .filter(c => !item.chargeType || String(c.chargeType ?? "").toLowerCase() === String(item.chargeType).toLowerCase())
      .filter(c => { const date = String(c.dateISO || c.date || "").slice(0,10); const from = String(item.effectiveFrom || "").slice(0,10); const until = String(item.effectiveUntil || "").slice(0,10); return (!from || !date || date >= from) && (!until || !date || date <= until); });
    const eligible = eligibleRows.reduce((sum, c) => sum + Math.max(0, finite(c.amount)), 0);
    if (eligible <= 0) continue;
    const kind = String(item.discountType ?? "").toLowerCase();
    const value = finite(item.discountValue ?? item.amount ?? item.value);
    const percentage = kind.includes("percent") || kind === "percentage";
    const recurringMonthly = String(item.discountFrequency || "").toLowerCase() === "monthly";
    let raw;
    if (percentage) raw = eligible * Math.min(100, Math.max(0, value)) / 100;
    else if (recurringMonthly) {
      const periods = new Set(eligibleRows.map(c => String(c.period || String(c.dateISO || c.date || "").slice(0,7))).filter(Boolean));
      raw = Math.max(0, value) * Math.max(1, periods.size);
    } else raw = Math.max(0, value);
    discount += raw;
  }
  discount = money(Math.min(due, discount));
  return { due, discount, paid, balance: money(Math.max(0, due - discount - paid)), creditBalance: money(Math.max(0, paid + discount - due)) };
}

export function calculateSettlementDiscount(outstandingBalance, settlementPayment) {
  const balance = money(Math.max(0, finite(outstandingBalance)));
  const payment = money(Math.max(0, finite(settlementPayment)));
  if (balance <= 0) throw new Error("There is no outstanding balance to settle.");
  if (payment <= 0 || payment >= balance) throw new Error("Settlement payment must be greater than zero and less than the outstanding balance.");
  return money(balance - payment);
}

export function calculateFinancialBalances({ students = [], charges = [], payments = [], discounts = [] } = {}) {
  return students.map(student => {
    const admissionNo = String(student.admissionNo ?? "");
    const studentDiscounts = discounts.filter(item => String(item.admissionNo ?? "") === admissionNo || (student.familyId && String(item.familyId ?? "") === String(student.familyId))).map(item => ({ ...item, admissionNo }));
    const totals = calculateFeeTotals({ charges, payments, discounts: studentDiscounts, admissionNo });
    return { admissionNo, name: student.studentName, phone: student.phone, className: student.className, section: student.section, rollNumber: student.rollNumber, familyId: student.familyId || "", ...totals };
  });
}

function matchesFeeStructureStudent(structure, student) {
  const configuredClass = String(structure.className ?? "").trim();
  const studentClass = String(student.className ?? student.officeClassAllotted ?? student.allocatedClass ?? "").trim();
  if (configuredClass && configuredClass !== "All classes" && configuredClass !== "*" && configuredClass !== studentClass) return false;
  const configuredSection = String(structure.section ?? "").trim();
  const studentSection = String(student.section ?? student.officeSectionAllotted ?? student.allocatedSection ?? "").trim();
  if (configuredSection && configuredSection !== studentSection) return false;
  if (String(structure.applicableTo ?? "").toLowerCase().includes("selected")) {
    const selected = String(structure.admissionNumbers ?? "").split(/[,;\s]+/).map(x => x.trim()).filter(Boolean);
    if (!selected.includes(String(student.admissionNo ?? "").trim())) return false;
  }
  return true;
}

export function buildMonthlyChargePlan({ students = [], structures = [], transportFees = [], existingCharges = [], month, createdAt = "", createdBy = "" } = {}) {
  if (!/^(0[1-9]|1[0-2])\d{4}$/.test(String(month ?? ""))) throw new Error("Month must be MMYYYY.");
  const mm = String(month).slice(0, 2), yyyy = String(month).slice(2);
  const date = "01" + mm + yyyy, dateISO = yyyy + "-" + mm + "-01";
  const chargeIds = new Set(existingCharges.map(x => String(x.id)));
  const charges = [], transportByStudent = new Map();
  for (const fee of transportFees) {
    const admissionNo = String(fee.admissionNo ?? "").trim();
    if (!admissionNo || String(fee.status ?? "Active") === "Inactive" || finite(fee.monthlyFee) <= 0) continue;
    const effective = String(fee.effectiveFrom ?? "");
    const effectiveMonth = /^\d{8}$/.test(effective) ? effective.slice(4, 8) + effective.slice(2, 4) : /^\d{4}-\d{2}-\d{2}$/.test(effective) ? effective.slice(0, 4) + effective.slice(5, 7) : "000000";
    if (effectiveMonth > yyyy + mm) continue;
    const until = String(fee.effectiveUntil ?? "");
    const untilMonth = /^\d{4}-\d{2}-\d{2}$/.test(until) ? until.slice(0,4) + until.slice(5,7) : /^\d{8}$/.test(until) ? until.slice(4,8) + until.slice(2,4) : "";
    if (untilMonth && untilMonth < yyyy + mm) continue;
    const prior = transportByStudent.get(admissionNo);
    if (!prior || effectiveMonth >= prior.effectiveMonth) transportByStudent.set(admissionNo, { ...fee, effectiveMonth });
  }
  const addCharge = (id, data) => { if (!chargeIds.has(id)) { chargeIds.add(id); charges.push({ id, data }); } };
  for (const student of students) {
    const admissionNo = String(student.admissionNo ?? "").trim();
    if (!admissionNo || ["Inactive","Left","Withdrawn"].includes(String(student.status ?? ""))) continue;
    const feeStartRaw = String(student.officeFeeFromMonth || student.feeStartMonth || student.feeStart || "").trim();
    const feeStartDigits = feeStartRaw.replace(/[^0-9]/g, "");
    const feeStartMonth = /^20\d{2}-\d{2}/.test(feeStartRaw) ? feeStartRaw.slice(0,4) + feeStartRaw.slice(5,7) : /^\d{2}\d{4}$/.test(feeStartDigits) ? feeStartDigits.slice(2,6) + feeStartDigits.slice(0,2) : /^20\d{4}$/.test(feeStartDigits) ? feeStartDigits : "";
    if (feeStartMonth && feeStartMonth > yyyy + mm) continue;
    for (const structure of structures) {
      if (structure.status === "Inactive" || structure.frequency !== "Monthly" || !matchesFeeStructureStudent(structure, student)) continue;
      const chargeDate = yyyy + "-" + mm + "-01";
      if (structure.effectiveFrom && String(structure.effectiveFrom).slice(0,10) > chargeDate) continue;
      if (structure.effectiveUntil && String(structure.effectiveUntil).slice(0,10) < chargeDate) continue;
      const feeHead = String(structure.feeHead || "Tuition Fee").trim(), amount = finite(structure.amount);
      if (!feeHead || amount <= 0) continue;
      const slug = feeHead.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const id = admissionNo + "-" + slug + "-" + month;
      const due = resolveDuePolicy(structure, yyyy, mm);
      addCharge(id, { id, date, dateISO, dueDate: due.dueDate, dueDateISO: due.dueDateISO, lateFineType: due.lateFineType, lateFineValue: due.lateFineValue, lateFineGraceDays: due.lateFineGraceDays, period: month, frequency: "Monthly", admissionNo, studentName: student.studentName, className: student.className, section: student.section, feeHead, chargeType: "Monthly Fee", amount, recordType: "charges", generated: true, createdAt, createdBy });
    }
    const transport = transportByStudent.get(admissionNo);
    if (transport) {
      const id = admissionNo + "-transport-" + month;
      addCharge(id, { id, date, dateISO, dueDate: date, dueDateISO: dateISO, period: month, frequency: "Monthly", admissionNo, studentName: student.studentName, className: student.className, section: student.section, feeHead: "Transport", chargeType: "Transport", transportRoute: transport.route || "", amount: finite(transport.monthlyFee), recordType: "charges", generated: true, createdAt, createdBy });
    }
  }
  return { charges, discounts: [] };
}

export function buildPeriodicChargePlan({ students = [], structures = [], existingCharges = [], frequency, period, createdAt = "", createdBy = "" } = {}) {
  const normalizedFrequency = frequency === "Yearly" ? "Annual" : frequency;
  const isAnnual = normalizedFrequency === "Annual";
  if (!["Quarterly", "Half-yearly", "Annual", "One-time"].includes(normalizedFrequency)) throw new Error("Unsupported fee frequency.");
  if (isAnnual && !/^20[0-9]{2}$/.test(String(period ?? ""))) throw new Error("Academic year start must be YYYY.");
  if (!isAnnual && frequency !== "One-time" && !/^(0[1-9]|1[0-2])[0-9]{4}$/.test(String(period ?? ""))) throw new Error("Billing period must be MMYYYY.");
  if (frequency === "One-time" && !/^20[0-9]{2}$/.test(String(period ?? ""))) throw new Error("One-time billing year must be YYYY.");
  const year = isAnnual || frequency === "One-time" ? String(period) : String(period).slice(2);
  const mm = isAnnual || frequency === "One-time" ? "04" : String(period).slice(0, 2);
  const date = "01" + mm + year, dateISO = year + "-" + mm + "-01";
  const ids = new Set(existingCharges.map(x => String(x.id))), charges = [];
  for (const student of students) {
    const admissionNo = String(student.admissionNo ?? "").trim();
    if (!admissionNo || ["Inactive","Left","Withdrawn"].includes(String(student.status ?? ""))) continue;
    for (const structure of structures) {
      if (structure.status === "Inactive" || structure.frequency !== normalizedFrequency && !(normalizedFrequency === "Annual" && structure.frequency === "Yearly") || !matchesFeeStructureStudent(structure, student)) continue;
      const feeStartRaw = String(student.officeFeeFromMonth || student.feeStartMonth || student.feeStart || "").trim();
      const feeStartDigits = feeStartRaw.replace(/[^0-9]/g, "");
      const feeStartMonth = /^20\d{2}-\d{2}/.test(feeStartRaw) ? feeStartRaw.slice(0,4) + feeStartRaw.slice(5,7) : /^\d{6}$/.test(feeStartDigits) ? feeStartDigits.slice(2,6) + feeStartDigits.slice(0,2) : /^20\d{4}$/.test(feeStartDigits) ? feeStartDigits : "";
      if (feeStartMonth && feeStartMonth > year + mm) continue;
      if (structure.effectiveFrom && String(structure.effectiveFrom).slice(0,10) > dateISO) continue;
      if (structure.effectiveUntil && String(structure.effectiveUntil).slice(0,10) < dateISO) continue;
      const feeHead = String(structure.feeHead || (isAnnual ? "Annual Fee" : frequency + " Fee")).trim(), amount = finite(structure.amount);
      if (!feeHead || amount <= 0) continue;
      const slug = feeHead.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const id = admissionNo + "-" + slug + (isAnnual ? "-annual-" + period : "-" + frequency.toLowerCase() + "-" + period);
      if (ids.has(id)) continue;
      ids.add(id);
      const due = resolveDuePolicy(structure, year, mm);
      charges.push({ id, data: { date, dateISO, dueDate: due.dueDate, dueDateISO: due.dueDateISO, lateFineType: due.lateFineType, lateFineValue: due.lateFineValue, lateFineGraceDays: due.lateFineGraceDays, period, ...(isAnnual ? { academicYear: year + "-" + (Number(year) + 1) } : { frequency: normalizedFrequency }), admissionNo, studentName: student.studentName, className: student.className, section: student.section, feeHead, amount, recordType: "charges", generated: true, createdAt, createdBy } });
    }
  }
  return { charges };
}

function resolveDuePolicy(structure, year, month) {
  const dueDay = Math.min(31, Math.max(1, Math.floor(finite(structure.dueDay) || 1)));
  const lastDay = new Date(Number(year), Number(month), 0).getDate();
  const day = Math.min(dueDay, lastDay);
  const dueDateISO = String(year) + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  return {
    dueDateISO,
    dueDate: String(day).padStart(2, "0") + String(month).padStart(2, "0") + String(year),
    lateFineType: String(structure.lateFineType || "None"),
    lateFineValue: Math.max(0, finite(structure.lateFineValue)),
    lateFineGraceDays: Math.max(0, Math.floor(finite(structure.lateFineGraceDays)))
  };
}

export function calculateLateFine(charge, asOfDate) {
  const type = String(charge?.lateFineType || "None").toLowerCase();
  const value = Math.max(0, finite(charge?.lateFineValue));
  const dueDate = String(charge?.dueDateISO || "").slice(0, 10);
  const today = String(asOfDate || "").slice(0, 10);
  if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate) || !/^\d{4}-\d{2}-\d{2}$/.test(today) || value <= 0 || type === "none") return 0;
  const due = Date.parse(dueDate + "T00:00:00Z"), now = Date.parse(today + "T00:00:00Z");
  if (!Number.isFinite(due) || !Number.isFinite(now) || now <= due) return 0;
  const daysLate = Math.floor((now - due) / 86400000);
  if (daysLate <= Math.max(0, Math.floor(finite(charge?.lateFineGraceDays)))) return 0;
  const amount = Math.max(0, finite(charge?.amount));
  if (type.includes("percent")) return money(amount * Math.min(100, value) / 100);
  if (type.includes("fixed")) return money(value);
  return 0;
}

function finite(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function money(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }

export function validateFeeReceipt({ admissionNo = "", paymentDate = "", amount = 0, today = "" } = {}) {
  const id = String(admissionNo).trim();
  if (!id) return { ok: false, message: "Select a valid student admission number." };
  const date = String(paymentDate).slice(0, 10);
  const parsedDate = new Date(date + "T00:00:00");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
    return { ok: false, message: "Enter a valid payment date." };
  }
  if (today && date > String(today).slice(0, 10)) {
    return { ok: false, message: "Future payment dates are not allowed." };
  }
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0 || Math.round(value * 100) !== value * 100) {
    return { ok: false, message: "Receipt amount must be greater than zero and have no more than two decimal places." };
  }
  return { ok: true, message: "" };
}
