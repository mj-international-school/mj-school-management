import assert from "node:assert/strict";
import { validateExamMark } from "../fresh-app/exam-engine.js";
const students = [
  { admissionNo: "A1", studentName: "Student A", className: "Class 5" },
  { admissionNo: "B1", studentName: "Student B", className: "Class 6" }
];
const valid = { examName: "Unit Test", className: "Class 5", admissionNo: "A1", subject: "Maths", maxMarks: 100, marks: 78 };
assert.deepEqual(validateExamMark(valid, students), { ok: true, message: "" });
assert.equal(validateExamMark({ ...valid, admissionNo: "UNKNOWN" }, students).ok, false);
assert.equal(validateExamMark({ ...valid, className: "Class 6" }, students).ok, false);
assert.equal(validateExamMark({ ...valid, studentName: "Wrong Student" }, students).ok, false);
assert.equal(validateExamMark({ ...valid, maxMarks: 0 }, students).ok, false);
assert.equal(validateExamMark({ ...valid, marks: -1 }, students).ok, false);
assert.equal(validateExamMark({ ...valid, marks: 101 }, students).ok, false);
assert.equal(validateExamMark({ ...valid, marks: 0 }, students).ok, true);
console.log("Exam engine tests passed: valid student/class/name mapping, positive maximum, zero floor and maximum-mark ceiling.");
