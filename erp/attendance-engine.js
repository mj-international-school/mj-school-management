/** Staff leave dates must not accept self or proxy attendance until the leave is marked Not Taken. */
export function isStaffOnLeave(staffId, date, leaveRows = []) {
  const id = String(staffId ?? "").trim();
  const day = String(date ?? "").slice(0, 10);
  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return leaveRows.some(row => {
    const status = String(row.status ?? "").trim().toLowerCase();
    if (!["approved", "taken"].includes(status)) return false;
    if (String(row.employeeId ?? "").trim() !== id) return false;
    const from = String(row.fromDate ?? "").slice(0, 10);
    const to = String(row.toDate ?? "").slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= day && day <= to;
  });
}

/** True when a canonical staff-attendance record already contains a check-in. */
export function hasStaffCheckIn(record = {}) {
  return Boolean(record && (record.checkInAt || String(record.checkInTime ?? "").trim() || record.checkInPhoto));
}
