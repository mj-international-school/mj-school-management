import assert from "node:assert/strict";
import { calculateFeeTotals, buildMonthlyChargePlan, buildPeriodicChargePlan, calculateLateFine, calculateSettlementDiscount, validateFeeReceipt } from "../erp/fee-engine.js";
import { calculatePayrollRow, isPayrollLocked } from "../erp/payroll-engine.js";
import { normalizeApprovalPolicy, policyMatches, canApprove, nextApprovalState } from "../erp/approval-engine.js";
import { validateExamMark } from "../erp/exam-engine.js";
import { stockMovementDelta, calculateAvailableStock } from "../erp/inventory-engine.js";
import { isStaffOnLeave } from "../erp/attendance-engine.js";
import { validateTimetableRows } from "../erp/timetable-engine.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("PASS", name);
}
function close(actual, expected, message) {
  assert.ok(Math.abs(actual - expected) < 0.011, message || `expected ${expected}, received ${actual}`);
}

test("monthly fee plan creates tuition and effective transport charges for active students only", () => {
  const plan = buildMonthlyChargePlan({
    students: [
      { admissionNo: "DUMMY-001", studentName: "Dummy Student", className: "Class 5", section: "A", status: "Active" },
      { admissionNo: "DUMMY-002", studentName: "Inactive Student", className: "Class 5", section: "A", status: "Inactive" }
    ],
    structures: [{ feeHead: "Tuition Fee", amount: 5000, frequency: "Monthly", className: "Class 5", status: "Active" }],
    transportFees: [{ admissionNo: "DUMMY-001", monthlyFee: 1200, route: "Test Route", effectiveFrom: "2026-11-01", status: "Active" }],
    month: "122026"
  });
  assert.equal(plan.charges.length, 2);
  assert.equal(plan.charges.reduce((s, x) => s + x.data.amount, 0), 6200);
  assert.ok(plan.charges.some(x => x.data.feeHead === "Transport"));
});

test("monthly fee generation is idempotent when existing charge IDs are supplied", () => {
  const input = {
    students: [{ admissionNo: "DUMMY-001", studentName: "Dummy", className: "Class 5", status: "Active" }],
    structures: [{ feeHead: "Tuition Fee", amount: 5000, frequency: "Monthly", className: "Class 5" }],
    month: "122026"
  };
  const first = buildMonthlyChargePlan(input);
  const second = buildMonthlyChargePlan({ ...input, existingCharges: first.charges.map(x => ({ id: x.id })) });
  assert.equal(second.charges.length, 0);
});

test("fee ledger calculates due, valid discount, paid amount and balance; excludes reversed payments", () => {
  const totals = calculateFeeTotals({
    admissionNo: "DUMMY-001",
    charges: [
      { admissionNo: "DUMMY-001", amount: 5000, feeHead: "Tuition Fee", period: "122026", dateISO: "2026-12-01" },
      { admissionNo: "DUMMY-001", amount: 1200, feeHead: "Transport", period: "122026", dateISO: "2026-12-01" },
      { admissionNo: "DUMMY-002", amount: 9000, feeHead: "Tuition Fee", period: "122026" }
    ],
    payments: [
      { admissionNo: "DUMMY-001", amount: 2000, status: "Paid" },
      { admissionNo: "DUMMY-001", amount: 800, status: "Reversed" }
    ],
    discounts: [{ admissionNo: "DUMMY-001", discountType: "Percentage", discountValue: 10, feeHead: "Tuition", period: "122026", status: "Approved" }]
  });
  assert.equal(totals.due, 6200);
  assert.equal(totals.discount, 500);
  assert.equal(totals.paid, 2000);
  assert.equal(totals.balance, 3700);
});

test("payroll applies three-late rule and authorised absent day deduction", () => {
  const person = { staffId: "DUMMY-TEACHER", staffCategory: "Teacher", salary: 30000 };
  const attendance = [
    { staffId: person.staffId, date: "2026-12-01", status: "Late", checkInTime: "10:00", checkOutTime: "14:15" },
    { staffId: person.staffId, date: "2026-12-02", status: "Late", checkInTime: "10:00", checkOutTime: "14:15" },
    { staffId: person.staffId, date: "2026-12-03", status: "Late", checkInTime: "10:00", checkOutTime: "14:15" },
    { staffId: person.staffId, date: "2026-12-04", status: "Absent", attendanceOverride: true, payrollDayExcluded: true, overrideReason: "Dummy test override" }
  ];
  const row = calculatePayrollRow(person, attendance, [], "122026", [{
    id: "DUMMY-RULE", enabled: true, scope: "all", arrivalTime: "09:30", departureTime: "14:15",
    lateThresholdMinutes: 15, halfDayAfterMinutes: 60, lateDeductAfter: 3, lateDeductDays: 1,
    absentDeductionDays: 1, salaryDivisor: 30
  }]);
  assert.equal(row.late, 3);
  assert.equal(row.absent, 1);
  close(row.attendanceDeduction, 2000);
  close(row.net, 28000);
});

test("unverified attendance is held out of payroll pending verification", () => {
  const row = calculatePayrollRow(
    { staffId: "DUMMY-TEACHER", staffCategory: "Teacher", salary: 30000 },
    [{ staffId: "DUMMY-TEACHER", date: "2026-12-05", status: "Pending Verification", checkInTime: "09:30" }],
    [], "122026", []
  );
  assert.equal(row.pendingVerification, 1);
  assert.equal(row.absent, 0);
  assert.equal(row.deduction, 0);
});

test("driver category is exempt from late-coming deductions", () => {
  const row = calculatePayrollRow(
    { staffId: "DUMMY-DRIVER", staffCategory: "Driver", salary: 15000 },
    [{ staffId: "DUMMY-DRIVER", date: "2026-12-01", status: "Late", lateMinutes: 40 }],
    [], "122026", []
  );
  assert.equal(row.late, 0);
  assert.equal(row.attendanceDeduction, 0);
});

test("payroll lock protects approved and paid payroll", () => {
  assert.equal(isPayrollLocked("Approved"), true);
  assert.equal(isPayrollLocked("Paid"), true);
  assert.equal(isPayrollLocked("Draft"), false);
});

test("approval amount boundaries and approver-role restrictions", () => {
  const policy = normalizeApprovalPolicy({ enabled: true, module: "expenses", transactionType: "Expense voucher", minAmount: 1000, maxAmount: 10000, approverRoles: ["director", "accountant"], steps: 2 });
  assert.equal(policyMatches(policy, { module: "expenses", transactionType: "Expense voucher", amount: 1000 }), true);
  assert.equal(policyMatches(policy, { module: "expenses", transactionType: "Expense voucher", amount: 10000 }), true);
  assert.equal(policyMatches(policy, { module: "expenses", transactionType: "Expense voucher", amount: 10001 }), false);
  assert.equal(canApprove(policy, { requestedByUid: "u1" }, { uid: "u2", role: "accountant" }), true);
  assert.equal(canApprove(policy, { requestedByUid: "u1" }, { uid: "u2", role: "teacher" }), false);
  assert.equal(canApprove(policy, { requestedByUid: "u2" }, { uid: "u2", role: "accountant" }), false);
});

test("multi-step approval remains pending until final stage and records immutable history", () => {
  const policy = { enabled: true, module: "expenses", transactionType: "Expense voucher", approverRoles: ["director", "accountant"], steps: 2 };
  const request = { status: "Pending", requestedByUid: "requester", approvalStage: 0, approvalHistory: [] };
  const first = nextApprovalState(request, "Approved", { uid: "accountant-1", role: "accountant", name: "Dummy Accountant" }, "", policy);
  assert.equal(first.status, "Pending");
  assert.equal(first.approvalStage, 1);
  const second = nextApprovalState({ ...request, ...first }, "Approved", { uid: "director-1", role: "director", name: "Dummy Director" }, "", policy);
  assert.equal(second.status, "Approved");
  assert.equal(second.approvalHistory.length, 2);
  assert.throws(() => nextApprovalState({ status: "Pending" }, "Rejected", { uid: "director-1" }, "", policy), /reason is required/i);
});

test("exam marks reject unknown student, class mismatch and marks above maximum", () => {
  const students = [{ admissionNo: "DUMMY-001", studentName: "Dummy Student", className: "Class 5" }];
  const base = { examName: "Dummy Unit Test", className: "Class 5", admissionNo: "DUMMY-001", subject: "Maths", maxMarks: 100, marks: 85 };
  assert.equal(validateExamMark(base, students).ok, true);
  assert.equal(validateExamMark({ ...base, marks: 101 }, students).ok, false);
  assert.equal(validateExamMark({ ...base, className: "Class 6" }, students).ok, false);
  assert.equal(validateExamMark({ ...base, admissionNo: "UNKNOWN" }, students).ok, false);
});

test("inventory stock movements add purchases and subtract sales", () => {
  assert.equal(stockMovementDelta({ transactionType: "Purchase", quantity: 10 }), 10);
  assert.equal(stockMovementDelta({ transactionType: "Sale", quantity: 3 }), -3);
  const stock = calculateAvailableStock(
    { sku: "DUMMY-SKU", openingStock: 20 },
    [{ sku: "DUMMY-SKU", transactionType: "Purchase", quantity: 10 }, { sku: "DUMMY-SKU", transactionType: "Sale", quantity: 4 }]
  );
  assert.equal(stock, 26);
});


test("taken leave overrides conflicting attendance and prevents double payroll deduction", () => {
  const person = { staffId: "DUMMY-LEAVE", staffCategory: "Teacher", salary: 30000 };
  const attendance = [
    { staffId: person.staffId, date: "2026-12-10", status: "Absent" },
    { staffId: person.staffId, date: "2026-12-11", status: "Absent" }
  ];
  const leaves = [
    { employeeId: person.staffId, fromDate: "2026-12-10", toDate: "2026-12-10", leaveType: "Casual", status: "Taken" },
    { employeeId: person.staffId, fromDate: "2026-12-11", toDate: "2026-12-11", leaveType: "Unpaid", status: "Taken" }
  ];
  const policies = [{ id: "DUMMY-LEAVE-POLICY", scope: "employee", employeeId: person.staffId, dateFrom: "2026-04-01", dateTo: "2027-03-31", casualAllowance: 1 }];
  const row = calculatePayrollRow(person, attendance, [], "122026", [
    { id: "DUMMY-RULE", enabled: true, scope: "all", salaryDivisor: 30, absentDeductionDays: 1 }
  ], leaves, policies);
  assert.equal(row.absent, 0);
  assert.equal(row.leaveDaysTaken, 2);
  assert.equal(row.paidLeaveDays, 1);
  assert.equal(row.unpaidLeaveDays, 1);
  close(row.leaveDeduction, 1000);
  close(row.attendanceDeduction, 0);
  close(row.net, 29000);
});


test("approved and taken leave block both self and proxy attendance dates", () => {
  const leaves = [
    { employeeId: "DUMMY-LEAVE", fromDate: "2026-12-10", toDate: "2026-12-12", status: "Approved" },
    { employeeId: "DUMMY-OTHER", fromDate: "2026-12-10", toDate: "2026-12-12", status: "Taken" },
    { employeeId: "DUMMY-LEAVE", fromDate: "2026-12-15", toDate: "2026-12-15", status: "Not Taken" },
    { employeeId: "DUMMY-LEAVE", fromDate: "2026-12-16", toDate: "2026-12-16", status: "Rejected" }
  ];
  assert.equal(isStaffOnLeave("DUMMY-LEAVE", "2026-12-11", leaves), true);
  assert.equal(isStaffOnLeave("DUMMY-LEAVE", "2026-12-12", leaves), true);
  assert.equal(isStaffOnLeave("DUMMY-LEAVE", "2026-12-15", leaves), false);
  assert.equal(isStaffOnLeave("DUMMY-LEAVE", "2026-12-16", leaves), false);
  assert.equal(isStaffOnLeave("DUMMY-LEAVE", "2026-12-20", leaves), false);
  assert.equal(isStaffOnLeave("DUMMY-OTHER", "2026-12-11", leaves), true);
});


test("Director absent override with reason excludes that day from payable salary exactly once", () => {
  const person = { staffId: "DUMMY-OVERRIDE", staffCategory: "Teacher", salary: 30000 };
  const attendance = [
    { staffId: person.staffId, date: "2026-12-08", status: "Absent", attendanceOverride: true, payrollDayExcluded: true, overrideReason: "Dummy Director override: attendance was incorrectly marked." }
  ];
  const row = calculatePayrollRow(person, attendance, [], "122026", [
    { id: "DUMMY-RULE", enabled: true, scope: "all", salaryDivisor: 30, absentDeductionDays: 1 }
  ]);
  assert.equal(row.absent, 1);
  close(row.attendanceDeduction, 1000);
  close(row.net, 29000);
});

test("fee structures can target a dynamic section and selected admission numbers", () => {
  const students = [
    { admissionNo: "DUMMY-A", studentName: "Section A", className: "Class 5", section: "A", status: "Active" },
    { admissionNo: "DUMMY-B", studentName: "Section B", className: "Class 5", section: "B", status: "Active" },
    { admissionNo: "DUMMY-C", studentName: "Not selected", className: "Class 5", section: "A", status: "Active" }
  ];
  const structures = [{ feeHead: "Lab Fee", amount: 300, frequency: "Monthly", className: "Class 5", section: "A", applicableTo: "Selected students only", admissionNumbers: "DUMMY-A, DUMMY-C", status: "Active" }];
  const plan = buildMonthlyChargePlan({ students, structures, month: "122026" });
  assert.deepEqual(plan.charges.map(x => x.data.admissionNo).sort(), ["DUMMY-A", "DUMMY-C"]);
  assert.ok(plan.charges.every(x => x.data.section === "A"));
});

test("periodic billing respects the student's fee start month", () => {
  const plan = buildPeriodicChargePlan({
    students: [
      { admissionNo: "DUMMY-BEFORE", studentName: "Before fee start", className: "Class 5", status: "Active", officeFeeFromMonth: "012027" },
      { admissionNo: "DUMMY-AFTER", studentName: "After fee start", className: "Class 5", status: "Active", officeFeeFromMonth: "042026" }
    ],
    structures: [{ feeHead: "Annual Fee", amount: 1000, frequency: "Annual", className: "Class 5", status: "Active" }],
    frequency: "Annual", period: "2026"
  });
  assert.deepEqual(plan.charges.map(x => x.data.admissionNo), ["DUMMY-AFTER"]);
});

test("monthly fee plan applies configured due date and late fine policy", () => {
  const plan = buildMonthlyChargePlan({
    students: [{ admissionNo: "DUMMY-DUE", studentName: "Due date", className: "Class 5", status: "Active" }],
    structures: [{ feeHead: "Tuition", amount: 2000, frequency: "Monthly", className: "Class 5", dueDay: 31, lateFineType: "Percentage", lateFineValue: 5, lateFineGraceDays: 3, status: "Active" }],
    month: "022027"
  });
  assert.equal(plan.charges[0].data.dueDateISO, "2027-02-28");
  assert.equal(plan.charges[0].data.lateFineType, "Percentage");
  assert.equal(calculateLateFine(plan.charges[0].data, "2027-03-03"), 0);
  assert.equal(calculateLateFine(plan.charges[0].data, "2027-03-04"), 100);
});

test("fixed late fine applies once after the configured grace period", () => {
  const charge = { amount: 2500, dueDateISO: "2026-12-10", lateFineType: "Fixed amount", lateFineValue: 75, lateFineGraceDays: 5 };
  assert.equal(calculateLateFine(charge, "2026-12-15"), 0);
  assert.equal(calculateLateFine(charge, "2026-12-16"), 75);
  assert.equal(calculateLateFine(charge, "2026-12-30"), 75);
});

test("one-time ledger settlement records the difference as a discount, not as payment", () => {
  assert.equal(calculateSettlementDiscount(12500, 9000), 3500);
  assert.equal(calculateSettlementDiscount(1000, 250), 750);
  assert.throws(() => calculateSettlementDiscount(1000, 1000), /less than the outstanding balance/i);
  assert.throws(() => calculateSettlementDiscount(1000, 0), /greater than zero/i);
});


test("ledger settlement discount affects balance only after Director approval", () => {
  const charges = [{ admissionNo: "DUMMY-SETTLE", amount: 12500 }];
  const pending = [{ admissionNo: "DUMMY-SETTLE", discountType: "Fixed amount", discountValue: 3500, status: "Pending" }];
  const rejected = [{ admissionNo: "DUMMY-SETTLE", discountType: "Fixed amount", discountValue: 3500, status: "Rejected" }];
  const approved = [{ admissionNo: "DUMMY-SETTLE", discountType: "Fixed amount", discountValue: 3500, status: "Approved" }];
  assert.equal(calculateFeeTotals({ charges, discounts: pending }).balance, 12500);
  assert.equal(calculateFeeTotals({ charges, discounts: rejected }).balance, 12500);
  assert.equal(calculateFeeTotals({ charges, discounts: approved }).balance, 9000);
});

test("approved settlement discount and actual receipt settle the ledger without double-counting payment", () => {
  const totals = calculateFeeTotals({
    charges: [{ admissionNo: "DUMMY-SETTLE", amount: 12500 }],
    payments: [{ admissionNo: "DUMMY-SETTLE", amount: 9000, status: "Received" }],
    discounts: [{ admissionNo: "DUMMY-SETTLE", discountType: "Fixed amount", discountValue: 3500, status: "Approved" }]
  });
  assert.equal(totals.due, 12500);
  assert.equal(totals.discount, 3500);
  assert.equal(totals.paid, 9000);
  assert.equal(totals.balance, 0);
});

test("settlement approval must be recalculated against the latest outstanding balance", () => {
  assert.equal(calculateSettlementDiscount(12500, 9000), 3500);
  assert.throws(() => calculateSettlementDiscount(7000, 9000), /less than the outstanding balance/i);
  assert.throws(() => calculateSettlementDiscount(0, 100), /no outstanding balance/i);
});

test("settlement amount rejects invalid precision and non-positive or full-balance offers", () => {
  assert.equal(calculateSettlementDiscount(1000.01, 750.01), 250);
  assert.throws(() => calculateSettlementDiscount(1000, -1), /greater than zero/i);
  assert.throws(() => calculateSettlementDiscount(1000, 1000), /less than the outstanding balance/i);
});


test("timetable allows optional activities, yoga and dance without mandatory weekly caps", () => {
  const subjects = [
    { name: "Art Club", type: "Activity", className: "Class 5" },
    { name: "Yoga", type: "Optional", className: "Class 5" },
    { name: "Dance", type: "Optional", className: "Class 5" },
    { name: "Robotics", type: "Optional", className: "Class 5" }
  ];
  const base = (period, subject, teacherId = "T1") => ({
    className: "Class 5", section: "A", day: "Monday", period,
    startTime: String(8 + period).padStart(2, "0") + ":00",
    endTime: String(8 + period).padStart(2, "0") + ":40",
    subject, teacherId
  });
  const optionalRows = [
    base(1, "Art Club"), base(2, "Art Club"), base(3, "Art Club"),
    base(4, "Yoga"), base(5, "Yoga"), base(6, "Dance"), base(7, "Dance"),
    base(8, "Robotics"), base(9, "Robotics")
  ];
  assert.equal(validateTimetableRows(optionalRows, { subjects }).ok, true);
  assert.match(validateTimetableRows([base(1, "Art Club", "T1"), { ...base(1, "Maths", "T1"), className: "Class 6" }]).issues[0].message, /overlapping time/i);
});


test("payroll applies the 15-minute late threshold and one-day deduction after three late days", () => {
  const person = { staffId: "DUMMY-LATE-BOUNDARY", staffCategory: "Teacher", salary: 30000 };
  const rows = [1,2,3].map(day => ({
    staffId: person.staffId, date: `2026-12-0${day}`, status: "Present",
    checkInTime: "09:45", checkOutTime: "14:15"
  }));
  const row = calculatePayrollRow(person, rows, [], "122026", [{
    enabled: true, scope: "all", arrivalTime: "09:30", departureTime: "14:15",
    lateThresholdMinutes: 15, halfDayAfterMinutes: 60, lateDeductAfter: 3,
    lateDeductDays: 1, salaryDivisor: 30
  }]);
  assert.equal(row.late, 3);
  assert.equal(row.half, 0);
  assert.equal(row.lateDeduction, 1);
  close(row.attendanceDeduction, 1000);
});

test("payroll treats more than one hour late or early departure as half day", () => {
  const person = { staffId: "DUMMY-HALF-BOUNDARY", staffCategory: "Teacher", salary: 30000 };
  const rows = [
    { staffId: person.staffId, date: "2026-12-01", status: "Present", checkInTime: "10:31", checkOutTime: "14:15" },
    { staffId: person.staffId, date: "2026-12-02", status: "Present", checkInTime: "09:30", checkOutTime: "13:14" }
  ];
  const row = calculatePayrollRow(person, rows, [], "122026", [{
    enabled: true, scope: "all", arrivalTime: "09:30", departureTime: "14:15",
    lateThresholdMinutes: 15, halfDayAfterMinutes: 60, salaryDivisor: 30
  }]);
  assert.equal(row.half, 2);
  assert.equal(row.late, 0);
  close(row.attendanceDeduction, 1000);
});

test("driver and sweeper remain exempt from late deductions even with a global rule", () => {
  const rule = { enabled: true, scope: "all", arrivalTime: "09:30", departureTime: "14:15", lateThresholdMinutes: 15, halfDayAfterMinutes: 60, lateDeductAfter: 3, lateDeductDays: 1, salaryDivisor: 30 };
  for (const staffCategory of ["Driver", "Sweeper"]) {
    const person = { staffId: "DUMMY-" + staffCategory.toUpperCase(), staffCategory, salary: 18000 };
    const rows = [1,2,3].map(day => ({ staffId: person.staffId, date: `2026-12-0${day}`, status: "Late", lateMinutes: 90 }));
    const row = calculatePayrollRow(person, rows, [], "122026", [rule]);
    assert.equal(row.late, 0);
    assert.equal(row.half, 0);
    assert.equal(row.attendanceDeduction, 0);
  }
});

test("timetable rejects duplicate class periods and teacher double-booking", () => {
  const row = (className, section, period, teacherId, startTime = "09:30", endTime = "10:00") => ({
    className, section, day: "Monday", period, startTime, endTime, subject: "Maths", teacherId
  });
  const duplicateClass = validateTimetableRows([row("Class 5", "A", 1, "T1"), row("Class 5", "A", 1, "T2")]);
  assert.equal(duplicateClass.ok, false);
  assert.ok(duplicateClass.issues.some(x => x.code === "class-slot"));
  const teacherDoubleBooked = validateTimetableRows([row("Class 5", "A", 1, "T1"), row("Class 6", "A", 1, "T1")]);
  assert.equal(teacherDoubleBooked.ok, false);
  assert.ok(teacherDoubleBooked.issues.some(x => x.code === "teacher-slot"));
});

test("timetable allows parallel classes and different sections when times do not overlap", () => {
  const row = (className, section, teacherId, startTime, endTime) => ({
    className, section, day: "Monday", period: 1, startTime, endTime, subject: "Maths", teacherId
  });
  const result = validateTimetableRows([
    row("Class 5", "A", "T1", "09:30", "10:00"),
    row("Class 5", "B", "T2", "09:30", "10:00"),
    row("Class 6", "A", "T3", "10:00", "10:30")
  ]);
  assert.equal(result.ok, true);
});

test("timetable overlap detection normalizes weekday case and rejects malformed clock times", () => {
  const row = (day, className, teacherId, startTime = "09:30", endTime = "10:00") => ({
    className, section: "A", day, period: 1, startTime, endTime, subject: "Maths", teacherId
  });
  const overlap = validateTimetableRows([
    row("Monday", "Class 5", "T1"),
    row("monday", "Class 6", "T1")
  ]);
  assert.equal(overlap.ok, false);
  assert.ok(overlap.issues.some(x => x.code === "teacher-overlap"));
  const malformed = validateTimetableRows([row("Tuesday", "Class 5", "T1", "9:30", "10:00")]);
  assert.equal(malformed.ok, false);
  assert.ok(malformed.issues.some(x => x.code === "incomplete"));
});

test("fee receipt validates student, date, future-date lock and positive currency amount", () => {
  const base = { admissionNo: "DUMMY-001", paymentDate: "2026-12-26", amount: 125.50, today: "2026-12-26" };
  assert.equal(validateFeeReceipt(base).ok, true);
  assert.equal(validateFeeReceipt({ ...base, paymentDate: "2026-12-25" }).ok, true);
  assert.equal(validateFeeReceipt({ ...base, paymentDate: "2026-12-27" }).ok, false);
  assert.equal(validateFeeReceipt({ ...base, paymentDate: "2026-02-31" }).ok, false);
  assert.equal(validateFeeReceipt({ ...base, admissionNo: "" }).ok, false);
  assert.equal(validateFeeReceipt({ ...base, amount: 0 }).ok, false);
  assert.equal(validateFeeReceipt({ ...base, amount: 1.234 }).ok, false);
});

console.log(`ERP dummy engine tests passed: ${passed}`);
