import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { buildMonthlyChargePlan, calculateFeeTotals } from "../fresh-app/fee-engine.js";

const env = await initializeTestEnvironment({
  projectId: "demo-mj-school",
  firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 }
});
const root = "schoolDataFresh2027";
const record = (db, module, id) => doc(db, root, module, "records", id);

try {
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, "users/director-flow"), { role: "director", active: true });
    await setDoc(doc(db, "users/student-flow"), { role: "student", active: true, admissionNo: "FLOW-001", className: "Class 4" });
    await setDoc(doc(db, "users/student-other"), { role: "student", active: true, admissionNo: "FLOW-002", className: "Class 4" });
  });

  const director = env.authenticatedContext("director-flow").firestore();
  const student = {
    admissionNo: "FLOW-001", studentName: "Workflow Student", className: "Class 4",
    siblingName: "Sibling Student", siblingAdmissionNo: "FLOW-002", siblingGroup: "FAMILY-FLOW"
  };
  await assertSucceeds(setDoc(record(director, "students", student.admissionNo), student));
  await assertSucceeds(setDoc(record(director, "feeStructures", "class4-tuition"), {
    className: "Class 4", feeHead: "Tuition", frequency: "Monthly", amount: 1500
  }));
  const transport = {
    admissionNo: student.admissionNo, studentName: student.studentName,
    route: "Route Test", monthlyFee: 450, effectiveFrom: "01012027", status: "Active"
  };
  await assertSucceeds(setDoc(record(director, "studentTransportFees", "FLOW-001-transport-01012027"), transport));

  const plan = buildMonthlyChargePlan({
    students: [student],
    structures: [{ className: "Class 4", feeHead: "Tuition", frequency: "Monthly", amount: 1500 }],
    transportFees: [transport],
    month: "012027",
    createdAt: "2027-01-01T00:00:00.000Z",
    createdBy: "director-flow"
  });
  assert.equal(plan.charges.length, 2);
  for (const item of plan.charges) await assertSucceeds(setDoc(record(director, "charges", item.id), item.data));

  const payment = {
    receiptNo: "FLOW-RCPT-001", admissionNo: student.admissionNo,
    studentName: student.studentName, date: "05012027", amount: 500,
    mode: "Cash", reference: "E2E test"
  };
  await assertSucceeds(setDoc(record(director, "payments", payment.receiptNo), payment));

  const studentDb = env.authenticatedContext("student-flow").firestore();
  const ownStudent = await assertSucceeds(getDoc(record(studentDb, "students", "FLOW-001")));
  assert.equal(ownStudent.data().siblingAdmissionNo, "FLOW-002");
  const ownTuition = await assertSucceeds(getDoc(record(studentDb, "charges", "FLOW-001-tuition-012027")));
  assert.equal(ownTuition.data().amount, 1500);
  await assertSucceeds(getDoc(record(studentDb, "charges", "FLOW-001-transport-012027")));
  await assertSucceeds(getDoc(record(studentDb, "payments", "FLOW-RCPT-001")));
  await assertFails(getDoc(record(studentDb, "students", "FLOW-002")));

  const totals = calculateFeeTotals({
    admissionNo: "FLOW-001", charges: plan.charges.map(x => x.data), payments: [payment]
  });
  assert.deepEqual(totals, { due: 1950, discount: 0, paid: 500, balance: 1450 });
  console.log("Admission-to-fee workflow E2E passed: director admission, sibling linkage, separate transport setup, monthly charge generation, payment receipt, student-owned reads, cross-student denial and fee ledger balance.");
} finally {
  await env.cleanup();
}
