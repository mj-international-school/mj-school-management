import assert from "node:assert/strict";
import { calculatePayrollRow, isPayrollLocked } from "../fresh-app/payroll-engine.js";

const person = { staffId: "T1", displayName: "Teacher", staffCategory: "Teacher", salary: 30000, advanceRecoveryPerMonth: 1500 };
const row = (day, extra = {}) => ({ staffId: "T1", date: day + "122026", status: "Present", lateMinutes: 0, earlyMinutes: 0, ...extra });
let result = calculatePayrollRow(person, [row("01", { lateMinutes: 15, status: "Late" }), row("02", { lateMinutes: 15, status: "Late" }), row("03", { lateMinutes: 15, status: "Late" })], [], "122026");
assert.equal(result.late, 3);
assert.equal(result.lateDeduction, 1);
assert.equal(result.attendanceDeduction, 1000, "three late arrivals deduct one full day");

result = calculatePayrollRow(person, [row("01", { lateMinutes: 60, status: "Late" }), row("02", { lateMinutes: 60, status: "Late" }), row("03", { lateMinutes: 60, status: "Late" }), row("04", { lateMinutes: 61, status: "Half Day" })], [], "122026");
assert.equal(result.late, 3);
assert.equal(result.half, 1);
assert.equal(result.attendanceDeduction, 1500, "three late arrivals plus one over-one-hour late equals 1.5 days");

result = calculatePayrollRow(person, [row("01", { earlyMinutes: 61 })], [], "122026");
assert.equal(result.half, 1);
assert.equal(result.attendanceDeduction, 500, "leaving more than one hour early deducts half a day");

result = calculatePayrollRow(person, [row("01", { status: "Absent" })], [], "122026");
assert.equal(result.absent, 1);
assert.equal(result.attendanceDeduction, 1000, "absence deducts one full day");

result = calculatePayrollRow({ ...person, staffCategory: "Driver" }, [
  row("01", { lateMinutes: 20, status: "Late" }),
  row("02", { lateMinutes: 70, status: "Half Day" }),
  row("03", { earlyMinutes: 61 })
], [], "122026");
assert.equal(result.late, 0, "support staff are exempt from late-coming deductions");
assert.equal(result.half, 1, "support staff still receive an early-departure half-day deduction");
assert.equal(result.attendanceDeduction, 500);

result = calculatePayrollRow(person, [], [
  { staffId: "T1", amount: 5000, recoveredAmount: 1000 },
  { staffId: "T1", amount: 500, recoveredAmount: 500 },
  { staffId: "T2", amount: 9000, recoveredAmount: 0 }
], "122026");
assert.equal(result.advanceRecovery, 1500, "advance recovery is capped by the monthly recovery setting");
assert.equal(result.net, 28500);

result = calculatePayrollRow(person, [row("01"), row("01", { status: "Absent" })], [], "122026");
assert.equal(result.absent, 1, "duplicate attendance rows for one staff member and date count once");

assert.equal(isPayrollLocked("Approved"), true);
assert.equal(isPayrollLocked("Paid"), true);
assert.equal(isPayrollLocked("Draft"), false);
assert.throws(() => calculatePayrollRow(person, [], [], "132026"), /MMYYYY/);
assert.throws(() => calculatePayrollRow({ ...person, staffId: "" }, [], [], "122026"), /Staff ID/);
console.log("Payroll engine tests passed: three-late rule, over-one-hour late, early departure, absence, support-staff exception, advance recovery cap, duplicate attendance protection and approved/paid locking.");
