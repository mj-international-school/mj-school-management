export function calculatePayrollRow(person, attendanceRows = [], advances = [], month) {
  if (!/^(0[1-9]|1[0-2])\\d{4}$/.test(String(month ?? ""))) throw new Error("Payroll month must be MMYYYY.");
  const staffId = String(person.staffId ?? "");
  if (!staffId) throw new Error("Staff ID is required.");
  const salary = Math.max(0, finite(person.salary));
  const eligibleForLateRule = !["Driver", "Staff", "Sweeper", "Other Staff"].includes(person.staffCategory);
  const monthRows = attendanceRows.filter(x => String(x.staffId ?? "") === staffId && /^\\d{8}$/.test(String(x.date ?? "")) && x.date.slice(2) === month);
  const byDate = new Map();
  for (const row of monthRows) byDate.set(row.date, row);
  let late = 0, half = 0, absent = 0;
  for (const row of byDate.values()) {
    if (row.status === "Absent") { absent++; continue; }
    const lateMinutes = Math.max(0, finite(row.lateMinutes));
    const earlyMinutes = Math.max(0, finite(row.earlyMinutes));
    if (eligibleForLateRule && lateMinutes > 60) { half++; continue; }
    if (earlyMinutes > 60) { half++; continue; }
    if (row.status === "Half Day") {
      if (eligibleForLateRule || earlyMinutes > 60 || lateMinutes <= 60) half++;
      continue;
    }
    if (eligibleForLateRule && (lateMinutes >= 15 && lateMinutes <= 60 || row.status === "Late")) late++;
  }
  const lateDeduction = eligibleForLateRule ? Math.floor(late / 3) : 0;
  const daily = salary / 30;
  const attendanceDeduction = money(daily * (half / 2 + absent + lateDeduction));
  const advanceBalance = advances
    .filter(x => String(x.staffId ?? "") === staffId)
    .reduce((sum, x) => sum + Math.max(0, finite(x.amount) - finite(x.recoveredAmount)), 0);
  const advanceRecovery = Math.min(advanceBalance, Math.max(0, finite(person.advanceRecoveryPerMonth)));
  const deduction = money(attendanceDeduction + advanceRecovery);
  return { person, late, half, absent, lateDeduction, attendanceDeduction, advanceRecovery: money(advanceRecovery), deduction, net: money(Math.max(0, salary - deduction)) };
}
export function isPayrollLocked(status) { return status === "Approved" || status === "Paid"; }
function finite(value) { const n = Number(value); return Number.isFinite(n) ? n : 0; }
function money(value) { return Math.round((value + Number.EPSILON) * 100) / 100; }
