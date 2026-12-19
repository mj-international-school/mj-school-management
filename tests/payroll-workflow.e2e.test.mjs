import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, writeBatch } from "firebase/firestore";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { calculatePayrollRow, isPayrollLocked } from "../fresh-app/payroll-engine.js";

const env = await initializeTestEnvironment({
  projectId: "demo-mj-school",
  firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 }
});
const root = "schoolDataFresh2027";
const record = (db, module, id) => doc(db, root, module, "records", id);

try {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users/payroll-director"), { role: "director", active: true });
  });
  const db = env.authenticatedContext("payroll-director").firestore();
  const month = "122026";
  const staff = { staffId: "PAY-T1", displayName: "Payroll Test Teacher", staffCategory: "Teacher", salary: 30000, advanceRecoveryPerMonth: 1200 };
  const attendance = [
    { staffId: "PAY-T1", date: "01122026", status: "Late", lateMinutes: 20 },
    { staffId: "PAY-T1", date: "02122026", status: "Late", lateMinutes: 20 },
    { staffId: "PAY-T1", date: "03122026", status: "Late", lateMinutes: 20 },
    { staffId: "PAY-T1", date: "04122026", status: "Absent" }
  ];
  const advances = [
    { advanceRef: "ADV-PAY-1", staffId: "PAY-T1", amount: 5000, recoveredAmount: 500 },
    { advanceRef: "ADV-PAY-2", staffId: "PAY-T1", amount: 500, recoveredAmount: 500 }
  ];
  await assertSucceeds(setDoc(record(db, "staff", staff.staffId), staff));
  for (const row of attendance) await assertSucceeds(setDoc(record(db, "staffAttendance", row.staffId + "-" + row.date), row));
  for (const advance of advances) await assertSucceeds(setDoc(record(db, "staffAdvances", advance.advanceRef), advance));

  const result = calculatePayrollRow(staff, attendance, advances, month);
  assert.equal(result.late, 3);
  assert.equal(result.absent, 1);
  assert.equal(result.lateDeduction, 1);
  assert.equal(result.attendanceDeduction, 2000);
  assert.equal(result.advanceRecovery, 1200);
  assert.equal(result.net, 26800);

  const payrollId = month + "-" + staff.staffId;
  const payroll = {
    month, staffId: staff.staffId, staffName: staff.displayName, basicSalary: staff.salary,
    lateCount: result.late, absentDays: result.absent, lateDeductionDays: result.lateDeduction,
    attendanceDeduction: result.attendanceDeduction, advanceRecovery: result.advanceRecovery,
    deductions: result.deduction, netPay: result.net, status: "Draft"
  };
  await assertSucceeds(setDoc(record(db, "payrollRecords", payrollId), payroll));
  assert.equal(isPayrollLocked("Draft"), false);
  await assertSucceeds(setDoc(record(db, "payrollRecords", payrollId), { status: "Approved" }, { merge: true }));
  const approved = (await getDoc(record(db, "payrollRecords", payrollId))).data();
  assert.equal(approved.status, "Approved");
  assert.equal(isPayrollLocked(approved.status), true);

  await assertFails(setDoc(record(db, "staffPayments", payrollId), {
    date: "31122026", staffId: staff.staffId, staffName: staff.displayName,
    month, amount: result.net - 1, mode: "Bank", payrollId
  }));
  const payment = {
    date: "31122026", staffId: staff.staffId, staffName: staff.displayName,
    month, amount: result.net, mode: "Bank", payrollId
  };
  const batch = writeBatch(db);
  batch.set(record(db, "staffPayments", month + "-" + staff.staffId), payment);
  batch.set(record(db, "payrollRecords", payrollId), { status: "Paid" }, { merge: true });
  let remainingRecovery = result.advanceRecovery;
  for (const advance of advances) {
    if (remainingRecovery <= 0) break;
    const outstanding = Math.max(0, advance.amount - advance.recoveredAmount);
    const applied = Math.min(outstanding, remainingRecovery);
    if (applied > 0) {
      batch.set(record(db, "staffAdvances", advance.advanceRef), {
        ...advance, recoveredAmount: advance.recoveredAmount + applied
      });
      remainingRecovery -= applied;
    }
  }
  await assertSucceeds(batch.commit());
  const paid = (await getDoc(record(db, "payrollRecords", payrollId))).data();
  assert.equal(paid.status, "Paid");
  assert.equal(isPayrollLocked(paid.status), true);
  assert.equal((await getDoc(record(db, "staffPayments", payrollId))).data().amount, 26800);
  assert.equal((await getDoc(record(db, "staffAdvances", "ADV-PAY-1"))).data().recoveredAmount, 1700);
  assert.equal((await getDoc(record(db, "staffAdvances", "ADV-PAY-2"))).data().recoveredAmount, 500);
  await assertFails(setDoc(record(db, "staffPayments", payrollId), { ...payment, amount: 1 }));
  await assertFails(deleteDoc(record(db, "staffPayments", payrollId)));
  console.log("Payroll workflow E2E passed: attendance deductions, capped advance recovery, draft calculation, Director approval, salary payment, advance ledger update, paid-state lock, amount matching and immutable payment records.");
} finally {
  await env.cleanup();
}
