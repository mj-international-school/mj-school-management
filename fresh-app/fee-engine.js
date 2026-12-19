export function calculateFeeTotals({ charges = [], payments = [], discounts = [], admissionNo = null } = {}) {
  const scopedCharges = charges.filter(x => admissionNo == null || String(x.admissionNo ?? "") === String(admissionNo));
  const scopedPayments = payments.filter(x => admissionNo == null || String(x.admissionNo ?? "") === String(admissionNo));
  const scopedDiscounts = discounts.filter(x => admissionNo == null || String(x.admissionNo ?? "") === String(admissionNo));
  const due = scopedCharges.reduce((sum, x) => sum + Math.max(0, finite(x.amount)), 0);
  const paid = scopedPayments.reduce((sum, x) => sum + Math.max(0, finite(x.amount)), 0);
  let discount = 0;
  for (const item of scopedDiscounts) {
    const eligible = scopedCharges
      .filter(c => !item.period || String(c.period ?? "") === String(item.period))
      .reduce((sum, c) => sum + Math.max(0, finite(c.amount)), 0);
    if (eligible <= 0) continue;
    const raw = item.discountType === "percent"
      ? eligible * Math.min(100, Math.max(0, finite(item.amount))) / 100
      : Math.max(0, finite(item.amount));
    discount += raw;
  }
  discount = Math.min(due, discount);
  return { due: money(due), discount: money(discount), paid: money(paid), balance: money(Math.max(0, due - discount - paid)) };
}

export function calculateFinancialBalances({ students = [], charges = [], payments = [], discounts = [] } = {}) {
  return students.map(student => {
    const admissionNo = String(student.admissionNo ?? "");
    const totals = calculateFeeTotals({ charges, payments, discounts, admissionNo });
    return { admissionNo, name: student.studentName, phone: student.phone, ...totals };
  });
}

export function buildMonthlyChargePlan({ students = [], structures = [], existingCharges = [], existingDiscounts = [], month, createdAt = "", createdBy = "" } = {}) {
  if (!/^(0[1-9]|1[0-2])\\d{4}$/.test(String(month ?? ""))) throw new Error("Month must be MMYYYY.");
  const [mm, yyyy] = [String(month).slice(0, 2), String(month).slice(2)];
  const date = "01" + mm + yyyy;
  const dateISO = yyyy + "-" + mm + "-01";
  const chargeIds = new Set(existingCharges.map(x => String(x.id)));
  const discountIds = new Set(existingDiscounts.map(x => String(x.id)));
  const charges = [], discounts = [];
  const studentByFamily = new Map();
  for (const student of students) {
    if (student.siblingGroup) studentByFamily.set(student.siblingGroup, (studentByFamily.get(student.siblingGroup) || 0) + 1);
  }
  for (const student of students) {
    const admissionNo = String(student.admissionNo ?? "").trim();
    if (!admissionNo) continue;
    const addCharge = (id, data) => {
      if (chargeIds.has(id)) return;
      chargeIds.add(id);
      charges.push({ id, data });
    };
    for (const structure of structures) {
      if (structure.frequency !== "Monthly" || String(structure.className ?? "").trim() !== String(student.className ?? "").trim()) continue;
      const feeHead = String(structure.feeHead || "Fee").trim();
      const amount = finite(structure.amount);
      if (!feeHead || amount < 0) continue;
      const slug = feeHead.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const id = admissionNo + "-" + slug + "-" + month;
      addCharge(id, { date, dateISO, dueDate: date, dueDateISO: dateISO, period: month, admissionNo, studentName: student.studentName, className: student.className, feeHead, amount, recordType: "charges", generated: true, createdAt, createdBy });
    }
    const transport = finite(student.transportFee);
    if (transport > 0) {
      const id = admissionNo + "-transport-" + month;
      addCharge(id, { date, dateISO, dueDate: date, dueDateISO: dateISO, period: month, admissionNo, studentName: student.studentName, className: student.className, feeHead: "Transport", transportRoute: student.transportRoute || "", amount: transport, recordType: "charges", generated: true, createdAt, createdBy });
    }
    const percent = Math.min(100, Math.max(0, finite(student.siblingDiscountPercent)));
    if (student.siblingGroup && (studentByFamily.get(student.siblingGroup) || 0) > 1 && percent > 0) {
      const id = admissionNo + "-sibling-" + month;
      if (!discountIds.has(id)) {
        discountIds.add(id);
        discounts.push({ id, data: { discountRef: id, date, period: month, admissionNo, discountType: "percent", amount: percent, reason: "Sibling discount", recordType: "discounts", generated: true, createdAt, createdBy } });
      }
    }
  }
  return { charges, discounts };
}

function finite(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
function money(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }

export function buildPeriodicChargePlan({ students = [], structures = [], existingCharges = [], frequency, period, createdAt = "", createdBy = "" } = {}) {
  const isAnnual = frequency === "Annual";
  if (!["Quarterly", "Half-yearly", "Annual"].includes(frequency)) throw new Error("Unsupported fee frequency.");
  if (isAnnual) {
    if (!/^20[0-9]{2}$/.test(String(period ?? ""))) throw new Error("Academic year start must be YYYY.");
  } else if (!/^(0[1-9]|1[0-2])[0-9]{4}$/.test(String(period ?? ""))) {
    throw new Error("Billing period must be MMYYYY.");
  }
  const year = isAnnual ? String(period) : String(period).slice(2);
  const mm = isAnnual ? "04" : String(period).slice(0, 2);
  const date = "01" + mm + year;
  const dateISO = year + "-" + mm + "-01";
  const ids = new Set(existingCharges.map(x => String(x.id)));
  const charges = [];
  for (const student of students) {
    const admissionNo = String(student.admissionNo ?? "").trim();
    if (!admissionNo) continue;
    for (const structure of structures) {
      if (structure.frequency !== frequency || String(structure.className ?? "").trim() !== String(student.className ?? "").trim()) continue;
      const feeHead = String(structure.feeHead || (isAnnual ? "Annual Fee" : frequency + " Fee")).trim();
      const amount = finite(structure.amount);
      if (!feeHead || amount < 0) continue;
      const slug = feeHead.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      const id = admissionNo + "-" + slug + (isAnnual ? "-annual-" + period : "-" + frequency.toLowerCase() + "-" + period);
      if (ids.has(id)) continue;
      ids.add(id);
      charges.push({ id, data: {
        date, dateISO, dueDate: date, dueDateISO: dateISO, period,
        ...(isAnnual ? { academicYear: year + "-" + (Number(year) + 1) } : { frequency }),
        admissionNo, studentName: student.studentName, className: student.className,
        feeHead, amount, recordType: "charges", generated: true, createdAt, createdBy
      }});
    }
  }
  return { charges };
}
