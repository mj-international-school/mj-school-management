import assert from "node:assert/strict";
import { buildMonthlyChargePlan, buildPeriodicChargePlan, calculateFeeTotals, calculateFinancialBalances } from "../fresh-app/fee-engine.js";

const charges = [
  { id: "a1", admissionNo: "A1", period: "012027", amount: 1000 },
  { id: "a2", admissionNo: "A1", period: "022027", amount: 500 },
  { id: "b1", admissionNo: "B1", period: "012027", amount: 2000 }
];
const payments = [
  { admissionNo: "A1", amount: 300 },
  { admissionNo: "B1", amount: 2500 }
];

assert.deepEqual(calculateFeeTotals({ charges, payments, admissionNo: "A1" }), {
  due: 1500, discount: 0, paid: 300, balance: 1200
});
assert.deepEqual(calculateFeeTotals({
  charges, payments, admissionNo: "A1",
  discounts: [{ admissionNo: "A1", period: "012027", discountType: "percent", amount: 10 }]
}), { due: 1500, discount: 100, paid: 300, balance: 1100 });
assert.equal(calculateFeeTotals({
  charges, admissionNo: "A1",
  discounts: [{ admissionNo: "A1", discountType: "fixed", amount: 250 }]
}).balance, 1250);
assert.equal(calculateFeeTotals({
  charges, admissionNo: "A1",
  discounts: [
    { admissionNo: "A1", discountType: "fixed", amount: 1200 },
    { admissionNo: "A1", discountType: "fixed", amount: 900 }
  ]
}).discount, 1500, "total discounts cannot exceed gross charges");
assert.equal(calculateFeeTotals({
  charges, admissionNo: "A1",
  discounts: [{ admissionNo: "A1", discountType: "percent", amount: 150 }]
}).discount, 1500, "percentage discounts are capped at 100%");
assert.equal(calculateFeeTotals({ charges, payments: [{ admissionNo: "A1", amount: 5000 }], admissionNo: "A1" }).balance, 0);
assert.equal(calculateFeeTotals({
  charges, admissionNo: "A1",
  discounts: [{ admissionNo: "B1", discountType: "fixed", amount: 1000 }]
}).discount, 0, "another student's discount must not affect this student");
assert.equal(calculateFeeTotals({
  charges, admissionNo: "A1",
  discounts: [{ admissionNo: "A1", period: "032027", discountType: "fixed", amount: 100 }]
}).discount, 0, "discount period must match eligible charges");

const balances = calculateFinancialBalances({
  students: [{ admissionNo: "A1", studentName: "Student A" }, { admissionNo: "B1", studentName: "Student B" }],
  charges, payments,
  discounts: [{ admissionNo: "A1", period: "012027", discountType: "percent", amount: 10 }]
});
assert.equal(balances[0].balance, 1100);
assert.equal(balances[1].balance, 0);
assert.equal(balances[1].discount, 0);

const students = [
  { admissionNo: "A1", studentName: "Student A", className: "Class 1", siblingName: "Student B", siblingAdmissionNo: "A2", siblingGroup: "F1" },
  { admissionNo: "A2", studentName: "Student B", className: "Class 1", siblingName: "Student A", siblingAdmissionNo: "A1", siblingGroup: "F1" },
  { admissionNo: "B1", studentName: "Student C", className: "Class 2" }
];
const transportFees = [
  { admissionNo: "A1", route: "Route A", monthlyFee: 400, effectiveFrom: "01012027", status: "Active" },
  { admissionNo: "A2", route: "Route B", monthlyFee: 500, effectiveFrom: "01022027", status: "Active" },
  { admissionNo: "B1", route: "Route C", monthlyFee: 300, effectiveFrom: "01012027", status: "Inactive" }
];
const structures = [
  { className: "Class 1", feeHead: "Tuition", frequency: "Monthly", amount: 1000 },
  { className: "Class 1", feeHead: "Tuition", frequency: "Monthly", amount: 1000 },
  { className: "Class 1", feeHead: "Activity Fee", frequency: "Monthly", amount: 200 },
  { className: "Class 2", feeHead: "Tuition", frequency: "Monthly", amount: 1200 },
  { className: "Class 1", feeHead: "Annual Fee", frequency: "Annual", amount: 500 }
];
const plan = buildMonthlyChargePlan({ students, structures, transportFees, month: "012027", createdAt: "now", createdBy: "director" });
assert.equal(plan.charges.length, 6, "duplicate fee structures should not create duplicate charges");
assert.equal(plan.charges.find(x => x.id === "A1-transport-012027").data.amount, 400);
assert.equal(plan.charges.some(x => x.id === "A2-transport-012027"), false, "future transport assignment must not bill before its effective month");
assert.equal(plan.charges.some(x => x.id === "B1-transport-012027"), false, "inactive transport assignment must not generate charges");
assert.equal(plan.charges.find(x => x.id === "A1-tuition-012027").data.dateISO, "2027-01-01");
assert.equal(plan.discounts.length, 0, "sibling details do not automatically create discounts; discounts stay in the separate fee module");
const rerun = buildMonthlyChargePlan({
  students, structures, month: "012027",
  existingCharges: plan.charges.map(x => ({ id: x.id })),
  transportFees, existingDiscounts: plan.discounts.map(x => ({ id: x.id }))
});
assert.equal(rerun.charges.length, 0, "rerunning the same month must not duplicate charges");
assert.equal(rerun.discounts.length, 0, "monthly generation does not create admission-linked sibling discounts");
const partial = buildMonthlyChargePlan({
  students, structures, transportFees, month: "012027",
  existingCharges: [{ id: "A1-tuition-012027" }]
});
assert.equal(partial.charges.some(x => x.id === "A1-tuition-012027"), false);
assert.throws(() => buildMonthlyChargePlan({ month: "132027" }), /MMYYYY/);
assert.throws(() => buildMonthlyChargePlan({ month: "12027" }), /MMYYYY/);
const missingAdmission = buildMonthlyChargePlan({
  students: [{ studentName: "No ID", className: "Class 1" }],
  structures, month: "012027"
});
assert.equal(missingAdmission.charges.length, 0);
console.log("Fee engine tests passed: student isolation, period matching, percentage/fixed discount caps, overpayment, per-student balances, duplicate structures, separately managed transport, no admission-form fee coupling, idempotent reruns, invalid month and missing admission number.");

const periodicStructures = [
  { className: "Class 1", feeHead: "Quarterly Tuition", frequency: "Quarterly", amount: 3000 },
  { className: "Class 1", feeHead: "Quarterly Tuition", frequency: "Quarterly", amount: 3500 },
  { className: "Class 1", feeHead: "Annual Fee", frequency: "Annual", amount: 5000 },
  { className: "Class 1", feeHead: "Annual Fee", frequency: "Annual", amount: 6000 }
];
const quarterly = buildPeriodicChargePlan({ students: [students[0]], structures: periodicStructures, frequency: "Quarterly", period: "042027" });
assert.equal(quarterly.charges.length, 1, "duplicate quarterly fee heads must be collapsed");
assert.equal(quarterly.charges[0].data.dateISO, "2027-04-01");
assert.equal(buildPeriodicChargePlan({ students: [students[0]], structures: periodicStructures, existingCharges: quarterly.charges, frequency: "Quarterly", period: "042027" }).charges.length, 0);
const annual = buildPeriodicChargePlan({ students: [students[0]], structures: periodicStructures, frequency: "Annual", period: "2027" });
assert.equal(annual.charges.length, 1, "duplicate annual fee heads must be collapsed");
assert.equal(annual.charges[0].data.academicYear, "2027-2028");
assert.throws(() => buildPeriodicChargePlan({ frequency: "Annual", period: "2027-28" }), /YYYY/);
const zeroPeriodic = buildPeriodicChargePlan({ students: [students[0]], structures: [{ className: "Class 1", feeHead: "Zero Fee", frequency: "Quarterly", amount: 0 }], frequency: "Quarterly", period: "042027" });
assert.equal(zeroPeriodic.charges.length, 0, "zero-value periodic fee structures must not generate charge records");
