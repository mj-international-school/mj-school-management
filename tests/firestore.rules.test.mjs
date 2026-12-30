import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { collection, doc, deleteDoc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where, runTransaction, writeBatch } from "firebase/firestore";
import { ref as storageRef, uploadBytes } from "firebase/storage";
import assert from "node:assert/strict";

const projectId = "demo-mj-school";
const env = await initializeTestEnvironment({
  projectId,
  firestore: {
    rules: readFileSync("firestore.rules", "utf8"),
    host: "127.0.0.1",
    port: 8080
  },
  storage: {
    rules: readFileSync("storage.rules", "utf8"),
    host: "127.0.0.1",
    port: 9199
  }
});

try {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "users/student-a"), { role: "student", active: true, admissionNo: "A-001", className: "Class 5" });
    await setDoc(doc(db, "users/student-b"), { role: "student", active: true, admissionNo: "B-002", className: "Class 5" });
    await setDoc(doc(db, "users/parent-a"), { role: "parent", active: true, admissionNo: "A-001", className: "Class 5", section: "A", childClasses: ["Class 5"], childClassSections: ["Class 5|A"], studentIds: ["student-doc-a"] });
    await setDoc(doc(db, "schoolDataFresh2027/rolePermissions/records/settings"), { users: { 'principal-a': { attendance: { view: true, add: true, edit: true } }, 'vice-principal-a': { attendance: { view: true, add: true, edit: true } }, 'vice-principal-b': { attendance: { view: true, add: true, edit: true } } }, roles: { student: { fees: { view: true } }, parent: { fees: { view: true }, attendance: { view: true }, exams: { view: true }, aiAcademics: { view: true }, communication: { view: true } }, principal: { attendance: { view: true, add: true, edit: true }, leaveRequests: { view: true, add: true, edit: true } }, vice_principal: { attendance: { view: true, add: true, edit: true } }, accountant: { approvalRequests: { view: true, add: true, edit: true } } } });
    await setDoc(doc(db, "users/teacher-a"), { role: "teacher", active: true, assignedClasses: ["Class 5"], assignedSubjects: ["Maths"] });
    await setDoc(doc(db, "users/teacher-b"), { role: "teacher", active: true, assignedClasses: ["Class 6"], assignedSubjects: ["Science"] });
    await setDoc(doc(db, "users/principal-a"), { role: "principal", staffId: "principal-1", active: true });
    await setDoc(doc(db, "users/vice-principal-a"), { role: "staff", staffCategory: "Vice Principal", employeeId: "vp-002", active: true });
    await setDoc(doc(db, "users/vice-principal-b"), { role: "staff", category: "Vice Principal", active: true });
    await setDoc(doc(db, "users/vice-principal-display"), { role: "vice principal", active: true });
    await setDoc(doc(db, "users/teacher-category-a"), { role: "staff", designation: "Teacher", employeeID: "teacher-employee", active: true, assignedClasses: ["Class 5"] });
    await setDoc(doc(db, "users/teacher-no-attendance-permission"), { role: "teacher", active: true });
    await setDoc(doc(db, "users/other-staff-a"), { role: "staff", staffType: "Other Staff", active: true });
    await setDoc(doc(db, "users/accountant-a"), { role: "accountant", active: true });
    await setDoc(doc(db, "users/custom-a"), { role: "staff", staffCategory: "Accountant", active: true });
    await setDoc(doc(db, "schoolDataFresh2027/rolePermissions/records/settings"), {
      roles: {
        student: { fees: { view: true }, aiAcademics: { view: true } },
        parent: { fees: { view: true }, attendance: { view: true }, exams: { view: true }, aiAcademics: { view: true }, communication: { view: true } },
        accountant: { approvalRequests: { view: true, add: true, edit: true }, accounts: { view: true } },
        principal: { attendance: { view: true, add: true, edit: true } },
        vice_principal: { attendance: { view: true, add: true, edit: true }, students: { view: true }, aiAcademics: { view: true } },
        teacher: { staffAttendance: { view: true, add: true }, attendance: { view: true, add: true, edit: true }, aiAcademics: { view: true } },
        other_staff: { attendance: { view: true } },
        staff: { attendance: { view: true } },
      },
      users: {
        "parent-a": { fees: { view: true } },
        "principal-a": { attendance: { view: true, add: true, edit: true }, leaveRequests: { view: true, add: true, edit: true } },
        "vice-principal-a": { attendance: { view: true, add: true, edit: true } },
        "vice-principal-b": { attendance: { view: true, add: true, edit: true } }
      }
    });
    await setDoc(doc(db, "schoolDataFresh2027/approvalPolicies/records/expense-rule"), { module: "expenses", transactionType: "Expense voucher", enabled: true, approverRoles: ["accountant"], steps: 2 });
    await setDoc(doc(db, "users/director-a"), { role: "director", active: true });
    await setDoc(doc(db, "users/director-inactive"), { role: "director", active: false });
    await setDoc(doc(db, "schoolDataFresh2027/charges/records/fee-a"), { admissionNo: "A-001", amount: 1000 });
    await setDoc(doc(db, "schoolDataFresh2027/charges/records/fee-b"), { admissionNo: "B-002", amount: 1200 });
    await setDoc(doc(db, "schoolDataFresh2027/payments/records/payment-a"), { admissionNo: "A-001", amount: 500 });
    await setDoc(doc(db, "schoolDataFresh2027/payments/records/payment-b"), { admissionNo: "B-002", amount: 600 });
    await setDoc(doc(db, "schoolDataFresh2027/attendance/records/class5-a"), { className: "Class 5", admissionNo: "A-001", status: "Present" });
    await setDoc(doc(db, "schoolDataFresh2027/attendance/records/class6-a"), { className: "Class 6", admissionNo: "C-003", status: "Present" });
    await setDoc(doc(db, "schoolDataFresh2027/examMarks/records/result-a"), { admissionNo: "A-001", resultStatus: "Published", totalObtained: 480 });
    await setDoc(doc(db, "schoolDataFresh2027/examMarks/records/result-b"), { admissionNo: "B-002", resultStatus: "Published", totalObtained: 450 });
    await setDoc(doc(db, "schoolDataFresh2027/homework/records/homework-class5"), { className: "Class 5", section: "A", status: "Published", title: "Maths" });
    await setDoc(doc(db, "schoolDataFresh2027/homework/records/homework-class6"), { className: "Class 6", section: "A", status: "Published", title: "Science" });
    await setDoc(doc(db, "schoolDataFresh2027/homework/records/homework-draft"), { className: "Class 5", section: "A", status: "Draft", title: "Draft" });
    await setDoc(doc(db, "schoolDataFresh2027/notices/records/notice-all"), { audience: "All", status: "Published", title: "All families", message: "School is open." });
    await setDoc(doc(db, "schoolDataFresh2027/notices/records/notice-class5"), { audience: "Class", className: "Class 5", status: "Published", title: "Class 5 notice", message: "Bring notebooks." });
    await setDoc(doc(db, "schoolDataFresh2027/notices/records/notice-class6"), { audience: "Class", className: "Class 6", status: "Published", title: "Class 6 notice", message: "Not for Class 5." });
    await setDoc(doc(db, "schoolDataFresh2027/notices/records/notice-student-a"), { audience: "Student", studentId: "student-doc-a", status: "Published", title: "Student A notice", message: "Bring ID card." });
    await setDoc(doc(db, "schoolDataFresh2027/notices/records/notice-student-b"), { audience: "Student", studentId: "student-doc-b", status: "Published", title: "Student B notice", message: "Private notice." });
    await setDoc(doc(db, "schoolDataFresh2027/notices/records/notice-draft"), { audience: "All", status: "Draft", title: "Unpublished notice" });
    await setDoc(doc(db, "schoolDataFresh2027/classwork/records/classwork-class5"), { className: "Class 5", section: "A", status: "Published", title: "Reading" });
    await setDoc(doc(db, "schoolDataFresh2027/holidayHomework/records/holiday-class5"), { className: "Class 5", section: "A", status: "Published", title: "Holiday work" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/teacher-1"), { staffId: "teacher-1", staffCategory: "Teacher", userId: "teacher-a" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/teacher-2"), { staffId: "teacher-2", staffCategory: "Teacher", userId: "teacher-b" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/principal-1"), { staffId: "principal-1", staffCategory: "Principal", userId: "principal-a" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/vp-002"), { staffId: "vp-002", staffCategory: "Vice Principal", userId: "vice-principal-a" });
    console.log("TEST teacher proxy attendance reads only the restricted attendance directory");
    await setDoc(doc(db, "schoolDataFresh2027/staffAttendanceDirectory/records/teacher-1"), { staffId: "teacher-1", name: "Teacher One", designation: "Teacher", staffCategory: "Teacher", status: "Active", active: true });
    await setDoc(doc(db, "schoolDataFresh2027/staffAttendanceDirectory/records/teacher-2"), { staffId: "teacher-2", name: "Teacher Two", designation: "Teacher", staffCategory: "Teacher", status: "Active", active: true });
    await setDoc(doc(db, "schoolDataFresh2027/staffAttendanceDirectory/records/vp-002"), { staffId: "vp-002", name: "Vice Principal", designation: "Vice Principal", staffCategory: "Vice Principal", status: "Active", active: true });
    await setDoc(doc(db, "schoolDataFresh2027/otherStaff/records/driver-1"), { staffId: "driver-1", designation: "Driver" });
    await setDoc(doc(db, "schoolDataFresh2027/staffAttendance/records/staff-no-permission-2026-12-29"), {
      id: "staff-no-permission-2026-12-29", staffId: "staff-no-permission", staffUid: "teacher-no-attendance-permission",
      date: "2026-12-29", entryType: "Self", status: "Attendance Incomplete",
      checkInAt: "2026-12-29T09:00:00.000Z", checkInTime: "09:00",
      checkInPhoto: { path: "schoolSettings/staffAttendance/staff-no-permission/2026-12-29/in/test.jpg" },
      updatedAt: new Date(), updatedBy: "teacher-no-attendance-permission"
    });
    await setDoc(doc(db, "schoolDataFresh2027/staffAttendance/records/teacher-1-2026-12-22"), {
      id: "teacher-1-2026-12-22", staffId: "teacher-1", staffUid: "teacher-a", staffName: "Teacher One",
      date: "2026-12-22", entryType: "Self", status: "Pending Verification",
      checkInAt: "2026-12-22T09:45:00.000Z", checkInTime: "09:45",
      checkInPhoto: { path: "schoolSettings/staffAttendance/teacher-1/2026-12-22/in/test.jpg" },
      updatedAt: new Date(), updatedBy: "teacher-a"
    });
    await setDoc(doc(db, "schoolDataFresh2027/staffLeaveLocks/records/teacher-1"), {
      staffId: "teacher-1", blockedDates: ["2026-12-22"], leaveRequestIds: ["leave-test"]
    });
    await setDoc(doc(db, "schoolDataFresh2027/staffLeaveLocks/records/teacher-2"), {
      staffId: "teacher-2", blockedDates: ["2026-12-22"], leaveRequestIds: ["leave-test-2"]
    });
    await setDoc(doc(db, "schoolDataFresh2027/leaveRequests/records/leave-atomic"), {
      employeeId: "teacher-1", fromDate: "2026-12-23", toDate: "2026-12-24", status: "Pending"
    });
    await setDoc(doc(db, "schoolDataFresh2027/students/records/restore-existing"), {
      studentName: "Existing live record", restoreMarker: "must-not-be-overwritten"
    });
  });

  console.log("TEST student own fee access");
  const student = env.authenticatedContext("student-a").firestore();
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/charges/records/fee-a")));
  await assertFails(getDoc(doc(student, "schoolDataFresh2027/charges/records/fee-b")));
  const parent = env.authenticatedContext("parent-a").firestore();
  console.log("TEST parent linked-child access and isolation");
  console.log("TEST parent profile and Director permission matrix are readable");
  await assertSucceeds(getDoc(doc(parent, "users/parent-a")));
  await assertSucceeds(getDoc(doc(parent, "schoolDataFresh2027/rolePermissions/records/settings")));
  console.log("TEST focused parent authorization after simplified rules");
  console.log("TEST parent linked-record permission and ownership checks");
  console.log("TEST parent can read only linked child fee, attendance and published results");
  console.log("PARENT CHECK own charge");
  await assertSucceeds(getDoc(doc(parent, "schoolDataFresh2027/charges/records/fee-a")));
  console.log("PARENT CHECK unrelated charge denied");
  await assertFails(getDoc(doc(parent, "schoolDataFresh2027/charges/records/fee-b")));
  console.log("PARENT CHECK own payment");
  await assertSucceeds(getDoc(doc(parent, "schoolDataFresh2027/payments/records/payment-a")));
  console.log("PARENT CHECK unrelated payment denied");
  await assertFails(getDoc(doc(parent, "schoolDataFresh2027/payments/records/payment-b")));
  console.log("PARENT CHECK own attendance");
  await assertSucceeds(getDoc(doc(parent, "schoolDataFresh2027/attendance/records/class5-a")));
  console.log("PARENT CHECK unrelated attendance denied");
  await assertFails(getDoc(doc(parent, "schoolDataFresh2027/attendance/records/class6-a")));
  console.log("PARENT CHECK own published result");
  await assertSucceeds(getDoc(doc(parent, "schoolDataFresh2027/examMarks/records/result-a")));
  console.log("PARENT CHECK unrelated result denied");
  await assertFails(getDoc(doc(parent, "schoolDataFresh2027/examMarks/records/result-b")));
  console.log("PARENT CHECK published class homework");
  await assertSucceeds(getDoc(doc(parent, "schoolDataFresh2027/homework/records/homework-class5")));
  await assertFails(getDoc(doc(parent, "schoolDataFresh2027/homework/records/homework-class6")));
  console.log("PARENT QUERY CHECK published all-family notices");
  const parentAllNotices = await getDocs(query(collection(parent, "schoolDataFresh2027/notices/records"), where("audience", "==", "All"), where("status", "==", "Published"), limit(50)));
  assert.equal(parentAllNotices.size, 1);
  console.log("PARENT QUERY CHECK notices for linked class only");
  const parentClassNotices = await getDocs(query(collection(parent, "schoolDataFresh2027/notices/records"), where("audience", "==", "Class"), where("className", "in", ["Class 5"]), where("status", "==", "Published"), limit(50)));
  assert.equal(parentClassNotices.size, 1);
  await assertFails(getDocs(query(collection(parent, "schoolDataFresh2027/notices/records"), where("audience", "==", "Class"), where("className", "in", ["Class 5", "Class 6"]), where("status", "==", "Published"), limit(50))));
  console.log("PARENT QUERY CHECK student notices only for linked admission");
  const parentStudentNotices = await getDocs(query(collection(parent, "schoolDataFresh2027/notices/records"), where("audience", "==", "Student"), where("studentId", "in", ["student-doc-a"]), where("status", "==", "Published"), limit(50)));
  assert.equal(parentStudentNotices.size, 1);
  await assertFails(getDocs(query(collection(parent, "schoolDataFresh2027/notices/records"), where("audience", "==", "Student"), where("studentId", "in", ["student-doc-a", "student-doc-b"]), where("status", "==", "Published"), limit(50))));
  await assertFails(getDoc(doc(parent, "schoolDataFresh2027/notices/records/notice-draft")));
  console.log("PARENT QUERY CHECK linked fee ledger query");
  const parentFees = await getDocs(query(collection(parent, "schoolDataFresh2027/charges/records"), where("admissionNo", "==", "A-001"), limit(150)));
  assert.equal(parentFees.size, 1);
  console.log("PARENT QUERY CHECK linked payment receipts query");
  const parentPayments = await getDocs(query(collection(parent, "schoolDataFresh2027/payments/records"), where("admissionNo", "==", "A-001"), limit(150)));
  assert.equal(parentPayments.size, 1);
  console.log("TEST student published academic work isolation");
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/homework/records/homework-class5")));
  await assertFails(getDoc(doc(student, "schoolDataFresh2027/homework/records/homework-class6")));
  await assertFails(getDoc(doc(student, "schoolDataFresh2027/homework/records/homework-draft")));
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/classwork/records/classwork-class5")));
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/holidayHomework/records/holiday-class5")));
  const studentPublished = await getDocs(query(
    collection(student, "schoolDataFresh2027/homework/records"),
    where("className", "==", "Class 5"),
    where("section", "==", "A"),
    where("status", "==", "Published"),
    limit(1000)
  ));
  assert.equal(studentPublished.size, 1);
  const parentPublished = await getDocs(query(
    collection(parent, "schoolDataFresh2027/homework/records"),
    where("className", "==", "Class 5"),
    where("section", "==", "A"),
    where("status", "==", "Published"),
    limit(1000)
  ));
  assert.equal(parentPublished.size, 1);

  console.log("TEST approval policy visibility and append-only decision history");
  const principal = env.authenticatedContext("principal-a").firestore();
  const accountant = env.authenticatedContext("accountant-a").firestore();
  await assertFails(getDoc(doc(principal, "schoolDataFresh2027/approvalPolicies/records/expense-rule")));
  await assertSucceeds(getDoc(doc(accountant, "schoolDataFresh2027/approvalPolicies/records/expense-rule")));
  const historyRef = doc(accountant, "schoolDataFresh2027/approvalRequests/records/request-a/approvalHistory/decision-a");
  await assertSucceeds(setDoc(historyRef, { decision: "Approved", actorUid: "accountant-a" }));
  await assertFails(updateDoc(historyRef, { decision: "Rejected" }));
  console.log("TEST teacher assigned class scope");
  const teacher = env.authenticatedContext("teacher-a").firestore();
  const teacherDirectory = await assertSucceeds(getDocs(collection(teacher, "schoolDataFresh2027/staffAttendanceDirectory/records")));
  assert.equal(teacherDirectory.size, 3);
  assert.ok(teacherDirectory.docs.every(x => Object.keys(x.data()).every(k => ["staffId","name","designation","staffCategory","status","active","updatedAt"].includes(k))));
  await assertFails(getDocs(collection(teacher, "schoolDataFresh2027/staff/records")));
  await assertFails(setDoc(doc(teacher, "schoolDataFresh2027/staffAttendanceDirectory/records/teacher-3"), { staffId: "teacher-3", name: "Hidden", active: true }));
  await assertSucceeds(getDoc(doc(teacher, "schoolDataFresh2027/attendance/records/class5-a")));
  await assertFails(getDoc(doc(teacher, "schoolDataFresh2027/attendance/records/class6-a")));

  console.log("TEST designated staff roles resolve in Firestore rules");
  const vicePrincipal = env.authenticatedContext("vice-principal-a").firestore();
  const vicePrincipalAlias = env.authenticatedContext("vice-principal-b").firestore();
  const categoryTeacher = env.authenticatedContext("teacher-category-a").firestore();
  const otherStaff = env.authenticatedContext("other-staff-a").firestore();
  const customStaff = env.authenticatedContext("custom-a").firestore();
  console.log("TEST VP permission matrix read");
  await assertSucceeds(getDoc(doc(vicePrincipal, "schoolDataFresh2027/rolePermissions/records/settings")));
  console.log("TEST VP display-name role alias and admissions records");
  const vicePrincipalDisplay = env.authenticatedContext("vice-principal-display").firestore();
  await assertSucceeds(getDoc(doc(vicePrincipalDisplay, "schoolDataFresh2027/studentDrafts/records/admission-a")));
  console.log("TEST VP attendance permission");
  await assertSucceeds(getDoc(doc(vicePrincipal, "schoolDataFresh2027/attendance/records/class5-a")));
  console.log("TEST VP category alias attendance permission");
  await assertSucceeds(getDoc(doc(vicePrincipalAlias, "schoolDataFresh2027/attendance/records/class5-a")));
  console.log("TEST teacher category alias attendance permission");
  await assertSucceeds(getDoc(doc(categoryTeacher, "schoolDataFresh2027/attendance/records/class5-a")));
  console.log("TEST other staff permission matrix read");
  await assertSucceeds(getDoc(doc(otherStaff, "schoolDataFresh2027/rolePermissions/records/settings")));
  console.log("TEST custom staff permission matrix read");
  await assertSucceeds(getDoc(doc(customStaff, "schoolDataFresh2027/rolePermissions/records/settings")));
  console.log("TEST VP denied Director-only validation");
  await assertFails(getDoc(doc(vicePrincipal, "schoolDataFresh2027/validationCentre/records/current")));
  console.log("TEST other staff student data isolation");
  await assertFails(getDoc(doc(otherStaff, "schoolDataFresh2027/students/records/restore-existing")));
  console.log("TEST custom staff student data isolation");
  await assertFails(getDoc(doc(customStaff, "schoolDataFresh2027/students/records/restore-existing")));
  console.log("TEST VP and Principal staff attendance module dependencies");
  console.log("TEST principal staff attendance scope");
  await assertSucceeds(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/teacher-1-17122026"), {
    staffId: "teacher-1", staffName: "Teacher One", staffCategory: "Teacher", date: "17122026", recordType: "staffAttendance"
  }));
  await assertSucceeds(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/driver-1-17122026"), {
    staffId: "driver-1", staffName: "Driver One", staffCategory: "Driver", date: "17122026", recordType: "staffAttendance"
  }));
  await assertSucceeds(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/principal-1-2026-12-17"), {
    staffId: "principal-1", staffName: "Principal One", staffCategory: "Principal", date: "2026-12-17", entryType: "Self", recordType: "staffAttendance"
  }));
  const vicePrincipalSelfDb = env.authenticatedContext("vice-principal-a").firestore();
  await assertSucceeds(setDoc(doc(vicePrincipalSelfDb, "schoolDataFresh2027/staffAttendance/records/vp-002-2026-12-17"), {
    staffId: "vp-002", staffName: "Vice Principal", staffCategory: "Vice Principal", date: "2026-12-17", entryType: "Self", recordType: "staffAttendance"
  }));
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/vp-002-2026-12-17"), {
    staffId: "vp-002", staffName: "Vice Principal", staffCategory: "Vice Principal", date: "2026-12-17", entryType: "Proxy", recordType: "staffAttendance"
  }));
  await assertFails(setDoc(doc(vicePrincipalSelfDb, "schoolDataFresh2027/staffAttendance/records/principal-1-2026-12-17"), {
    staffId: "principal-1", staffName: "Principal One", staffCategory: "Principal", date: "2026-12-17", entryType: "Proxy", recordType: "staffAttendance"
  }));
  console.log("TEST teacher can read only own staff attendance and own leave lock");
  await assertSucceeds(getDoc(doc(teacher, "schoolDataFresh2027/staffAttendance/records/teacher-1-2026-12-22")));
  await assertFails(getDoc(doc(teacher, "schoolDataFresh2027/staffAttendance/records/teacher-2-2026-12-22")));
  await assertSucceeds(getDoc(doc(teacher, "schoolDataFresh2027/staffLeaveLocks/records/teacher-1")));
  await assertFails(getDoc(doc(teacher, "schoolDataFresh2027/staffLeaveLocks/records/teacher-2")));
  const teacherCategoryDb = env.authenticatedContext("teacher-category-a").firestore();
  await setDoc(doc(teacherCategoryDb, "schoolDataFresh2027/staffAttendance/records/teacher-employee-2026-12-28"), {
    id: "teacher-employee-2026-12-28", staffId: "teacher-employee", staffUid: "teacher-category-a",
    date: "2026-12-28", entryType: "Self", status: "Attendance Incomplete",
    checkInAt: "2026-12-28T09:30:00.000Z", checkInTime: "09:30",
    checkInPhoto: { path: "schoolSettings/staffAttendance/teacher-employee/2026-12-28/in/test.jpg" },
    updatedAt: serverTimestamp(), updatedBy: "teacher-category-a"
  }).catch(error => { throw error; });
  console.log("TEST self check-out remains possible for an already checked-in staff UID");
  const noPermissionStaff = env.authenticatedContext("teacher-no-attendance-permission").firestore();
  await assertSucceeds(updateDoc(doc(noPermissionStaff, "schoolDataFresh2027/staffAttendance/records/staff-no-permission-2026-12-29"), {
    checkOutAt: "2026-12-29T14:15:00.000Z", checkOutTime: "14:15",
    checkOutPhoto: { path: "schoolSettings/staffAttendance/staff-no-permission/2026-12-29/out/test.jpg" },
    status: "Pending Verification", updatedAt: serverTimestamp(), updatedBy: "teacher-no-attendance-permission"
  }));
  console.log("TEST teacher photo check-in and check-out");
  const attendanceRef = doc(teacher, "schoolDataFresh2027/staffAttendance/records/teacher-1-18122026");
  await assertSucceeds(setDoc(attendanceRef, {
    id: "teacher-1-18122026", staffId: "teacher-1", staffUid: "teacher-a", staffName: "Teacher One",
    date: "18122026", entryType: "Self", status: "Attendance Incomplete",
    checkInAt: "2026-12-18T09:45:00.000Z", checkInTime: "09:45",
    checkInPhoto: { path: "schoolSettings/staffAttendance/teacher-1/18122026/in/123.jpg" },
    updatedAt: serverTimestamp(), updatedBy: "teacher-a"
  }));
  const checkoutAuditId = "teacher-checkout-audit";
  const checkoutBatch = writeBatch(teacher);
  checkoutBatch.update(attendanceRef, {
    checkOutAt: "2026-12-18T14:15:00.000Z", checkOutTime: "14:15",
    checkOutPhoto: { path: "schoolSettings/staffAttendance/teacher-1/18122026/out/124.jpg" },
    status: "Pending Verification", updatedAt: serverTimestamp(), updatedBy: "teacher-a", _auditEventId: checkoutAuditId
  });
  checkoutBatch.set(doc(teacher, "schoolDataFresh2027/auditLogs/records/teacher-checkout-audit"), {
    action: "UPDATE", collection: "staffAttendance", recordId: "teacher-1-18122026", auditId: checkoutAuditId,
    actorUid: "teacher-a", actorName: "Teacher One", actorRole: "teacher",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:03:00.000Z", recordType: "auditLogs"
  });
  await assertSucceeds(checkoutBatch.commit());
  const otherTeacher = env.authenticatedContext("teacher-b").firestore();
  await assertFails(updateDoc(doc(otherTeacher, "schoolDataFresh2027/staffAttendance/records/teacher-1-18122026"), {
    checkOutAt: "2026-12-18T14:15:00.000Z", checkOutTime: "14:15",
    checkOutPhoto: { path: "schoolSettings/staffAttendance/teacher-1/18122026/out/forbidden.jpg" },
    status: "Pending Verification", updatedAt: serverTimestamp(), updatedBy: "teacher-b", staffUid: "teacher-b"
  }));

  console.log("TEST leave approval requires atomic lock documents");
  const leaveAtomicRef = doc(principal, "schoolDataFresh2027/leaveRequests/records/leave-atomic");
  await assertFails(updateDoc(leaveAtomicRef, { status: "Approved" }));
  await assertSucceeds(setDoc(doc(principal, "schoolDataFresh2027/staffLeaveLocks/records/teacher-1"), {
    staffId: "teacher-1", blockedDates: ["2026-12-22", "2026-12-23", "2026-12-24"],
    leaveRequestIds: ["leave-test", "leave-atomic"]
  }, { merge: true }));
  await assertSucceeds(updateDoc(leaveAtomicRef, { status: "Approved" }));
  console.log("TEST server-enforced leave lock and Director absent override");
  const leaveDayRef = doc(principal, "schoolDataFresh2027/staffAttendance/records/teacher-1-2026-12-22");
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/teacher-2-2026-12-22"), {
    id: "teacher-2-2026-12-22", staffId: "teacher-2", staffName: "Teacher Two",
    date: "2026-12-22", entryType: "Proxy", status: "Pending Verification", proxyName: "Proxy",
    proxyReason: "Test", updatedAt: serverTimestamp(), updatedBy: "principal-a"
  }));
  await assertFails(updateDoc(leaveDayRef, {
    status: "Verified", checkOutAt: "2026-12-22T14:15:00.000Z", checkOutTime: "14:15",
    checkOutPhoto: { path: "schoolSettings/staffAttendance/teacher-1/2026-12-22/out/blocked.jpg" },
    updatedAt: serverTimestamp(), updatedBy: "principal-a"
  }));
  const leaveDirector = env.authenticatedContext("director-a").firestore();
  const leaveDayDirectorRef = doc(leaveDirector, "schoolDataFresh2027/staffAttendance/records/teacher-1-2026-12-22");
  await assertSucceeds(updateDoc(leaveDayDirectorRef, {
    status: "Absent", attendanceOverride: true, payrollDayExcluded: true,
    overrideReason: "Director verified that leave was taken; attendance entry invalid.",
    overriddenAt: "2026-12-22T16:00:00.000Z", overriddenBy: "director-a",
    updatedAt: serverTimestamp(), updatedBy: "director-a"
  }));
  await assertFails(setDoc(doc(otherTeacher, "schoolDataFresh2027/staffAttendance/records/teacher-2-2026-12-22"), {
    id: "teacher-2-2026-12-22", staffId: "teacher-2", staffName: "Teacher Two", staffUid: "teacher-b",
    date: "2026-12-22", entryType: "Self", status: "Attendance Incomplete",
    checkInAt: "2026-12-22T09:45:00.000Z", checkInTime: "09:45",
    checkInPhoto: { path: "schoolSettings/staffAttendance/teacher-2/2026-12-22/in/blocked.jpg" },
    updatedAt: serverTimestamp(), updatedBy: "teacher-b"
  }));
  console.log("TEST Director access");
  console.log("TEST teacher attendance photo ownership");
  const teacherStorage = env.authenticatedContext("teacher-a").storage();
  const image = new Blob(["attendance-photo"], { type: "image/jpeg" });
  await assertSucceeds(uploadBytes(storageRef(teacherStorage, "schoolSettings/staffAttendance/teacher-1/18122026/arrival/arrival.jpg"), image, { contentType: "image/jpeg" }));
  await assertFails(uploadBytes(storageRef(teacherStorage, "schoolSettings/staffAttendance/teacher-2/18122026/arrival/arrival.jpg"), image, { contentType: "image/jpeg" }));
  console.log("TEST academic attachment MIME and size restrictions");
  const academicPdf = new Blob(["sample-pdf"], { type: "application/pdf" });
  await assertSucceeds(uploadBytes(storageRef(teacherStorage, "academicAttachments/test-attachment/sample.pdf"), academicPdf, { contentType: "application/pdf" }));
  const executablePayload = new Blob(["not-a-pdf"], { type: "text/html" });
  await assertFails(uploadBytes(storageRef(teacherStorage, "academicAttachments/test-attachment/payload.html"), executablePayload, { contentType: "text/html" }));
  const oversizedPayload = new Blob([new Uint8Array(15 * 1024 * 1024 + 1)], { type: "application/pdf" });
  await assertFails(uploadBytes(storageRef(teacherStorage, "academicAttachments/test-attachment/oversized.pdf"), oversizedPayload, { contentType: "application/pdf" }));
  const anonymousStorage = env.unauthenticatedContext().storage();
  await assertFails(uploadBytes(storageRef(anonymousStorage, "academicAttachments/test-attachment/anonymous.pdf"), academicPdf, { contentType: "application/pdf" }));

  const director = env.authenticatedContext("director-a").firestore();
  console.log("TEST active profile-based Director access");
  await assertSucceeds(getDoc(doc(director, "schoolDataFresh2027/validationCentre/records/current")));
  console.log("TEST inactive profile-based Director is denied Director-only access");
  const inactiveDirector = env.authenticatedContext("director-inactive").firestore();
  await assertFails(getDoc(doc(inactiveDirector, "schoolDataFresh2027/validationCentre/records/current")));
  console.log("TEST confirmed bootstrap Director UID retains access even without a profile");
  const bootstrapDirector = env.authenticatedContext("RBOpftGUzKhH5LZZmZsFYQzCb9s2").firestore();
  await assertSucceeds(getDoc(doc(bootstrapDirector, "schoolDataFresh2027/validationCentre/records/current")));
  await assertSucceeds(setDoc(doc(bootstrapDirector, "schoolDataFresh2027/validationCentre/records/bootstrap-uid-check"), { verificationOnly: true }));
  await assertSucceeds(deleteDoc(doc(bootstrapDirector, "schoolDataFresh2027/validationCentre/records/bootstrap-uid-check")));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "users/RBOpftGUzKhH5LZZmZsFYQzCb9s2"), { role: "director", active: false });
  });
  console.log("TEST confirmed bootstrap Director UID retains access with an inactive profile");
  await assertSucceeds(getDoc(doc(bootstrapDirector, "schoolDataFresh2027/validationCentre/records/current")));
  console.log("TEST additive backup restore never overwrites existing records");
  const existingBackupRef = doc(director, "schoolDataFresh2027/students/records/restore-existing");
  const existingRestore = await runTransaction(director, async transaction => {
    const current = await transaction.get(existingBackupRef);
    if (current.exists()) return false;
    transaction.set(existingBackupRef, { studentName: "Backup version", restoredFromBackup: true });
    return true;
  });
  assert.equal(existingRestore, false);
  assert.equal((await getDoc(existingBackupRef)).data().restoreMarker, "must-not-be-overwritten");
  const missingBackupRef = doc(director, "schoolDataFresh2027/students/records/restore-missing");
  const missingRestore = await assertSucceeds(runTransaction(director, async transaction => {
    const current = await transaction.get(missingBackupRef);
    if (current.exists()) return false;
    transaction.set(missingBackupRef, { studentName: "Restored missing record", restoredFromBackup: true });
    return true;
  }));
  assert.equal(missingRestore, true);
  await assertSucceeds(getDoc(missingBackupRef));
  await assertSucceeds(getDoc(doc(director, "schoolDataFresh2027/charges/records/fee-b")));
  await assertSucceeds(setDoc(doc(director, "schoolDataFresh2027/salesReturns/records/return-a"), { amount: 100, status: "Recorded" }));
  await assertSucceeds(setDoc(doc(director, "schoolDataFresh2027/cashClosings/records/2026-12-21"), { date: "2026-12-21", status: "Closed" }));
  console.log("TEST Director-only ERP Validation Centre access");
  const validationRef = doc(director, "schoolDataFresh2027/validationCentre/records/current");
  await assertSucceeds(setDoc(validationRef, { summary: { pct: 0 }, permissionChecks: [], duplicateChecks: [], updatedBy: "director-a" }));
  await assertSucceeds(getDoc(validationRef));
  await assertFails(getDoc(doc(principal, "schoolDataFresh2027/validationCentre/records/current")));
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/validationCentre/records/unauthorised"), { summary: { pct: 100 } }));
  console.log("TEST isolated dummy timetable entry: Director create, read, class view, teacher view and cleanup");
  const dummyTimetableRef = doc(director, "schoolDataFresh2027/personSchedules/records/dummy-timetable-verification");
  const dummyTimetable = {
    id: "dummy-timetable-verification",
    className: "Class 5", section: "A", day: "Monday", period: 1,
    startTime: "09:30", endTime: "10:10", subject: "Mathematics",
    teacherId: "DUMMY-TEACHER-001", teacherName: "Dummy Teacher",
    recordType: "personSchedules", verificationOnly: true
  };
  await assertSucceeds(setDoc(dummyTimetableRef, dummyTimetable));
  const dummyRead = await assertSucceeds(getDoc(dummyTimetableRef));
  assert.equal(dummyRead.data().subject, "Mathematics");
  assert.equal(dummyRead.data().className, "Class 5");
  assert.equal(dummyRead.data().section, "A");
  const classView = await assertSucceeds(getDocs(query(collection(director, "schoolDataFresh2027/personSchedules/records"), where("className", "==", "Class 5"), where("section", "==", "A"))));
  assert.ok(classView.docs.some(x => x.id === "dummy-timetable-verification"));
  const teacherView = await assertSucceeds(getDocs(query(collection(director, "schoolDataFresh2027/personSchedules/records"), where("teacherId", "==", "DUMMY-TEACHER-001"))));
  assert.ok(teacherView.docs.some(x => x.id === "dummy-timetable-verification"));
  await assertSucceeds(deleteDoc(dummyTimetableRef));
  assert.equal((await getDoc(dummyTimetableRef)).exists(), false);
  console.log("TEST atomic audit trail and fabricated event rejection");
  const auditEntry = doc(principal, "schoolDataFresh2027/auditLogs/records/audit-principal");
  const auditedAttendance = doc(principal, "schoolDataFresh2027/attendance/records/audit-atomic-attendance");
  const auditBatch = writeBatch(principal);
  auditBatch.set(auditedAttendance, { admissionNo: "A-001", className: "Class 5", status: "Present", verificationOnly: true, _auditEventId: "audit-principal" });
  auditBatch.set(auditEntry, {
    action: "CREATE", collection: "attendance", recordId: "audit-atomic-attendance", auditId: "audit-principal",
    actorUid: "principal-a", actorName: "Principal A", actorRole: "principal",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:00:00.000Z", recordType: "auditLogs"
  });
  await assertSucceeds(auditBatch.commit());
  await assertSucceeds(getDoc(doc(director, "schoolDataFresh2027/auditLogs/records/audit-principal")));
  await assertFails(getDoc(auditEntry));
  await assertFails(updateDoc(auditEntry, { action: "DELETE" }));
  await assertFails(deleteDoc(auditEntry));
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/auditLogs/records/audit-spoof-existing"), {
    action: "SET", collection: "attendance", recordId: "audit-atomic-attendance", auditId: "fabricated-audit-id",
    actorUid: "principal-a", actorName: "Principal A", actorRole: "principal",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:00:00.000Z", recordType: "auditLogs"
  }));
  const forgedCreateBatch = writeBatch(principal);
  forgedCreateBatch.update(auditedAttendance, { _auditEventId: "forged-create-id" });
  forgedCreateBatch.set(doc(principal, "schoolDataFresh2027/auditLogs/records/audit-forged-create"), {
    action: "CREATE", collection: "attendance", recordId: "audit-atomic-attendance", auditId: "forged-create-id",
    actorUid: "principal-a", actorName: "Principal A", actorRole: "principal",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:00:00.000Z", recordType: "auditLogs"
  });
  await assertFails(forgedCreateBatch.commit());
  const transactionAuditId = "transaction-audit";
  await assertSucceeds(runTransaction(director, async tx => {
    const attendanceRef = doc(director, "schoolDataFresh2027/attendance/records/audit-atomic-attendance");
    const chargeRef = doc(director, "schoolDataFresh2027/charges/records/fee-a");
    await tx.get(attendanceRef);
    await tx.get(chargeRef);
    tx.update(attendanceRef, { status: "Present", _auditEventId: transactionAuditId });
    tx.update(chargeRef, { auditVerificationOnly: true, _auditEventId: transactionAuditId });
    tx.set(doc(director, "schoolDataFresh2027/auditLogs/records/transaction-audit"), {
      action: "TRANSACTION", collection: "attendance", recordId: "audit-atomic-attendance",
      auditId: transactionAuditId, primaryAction: "UPDATE",
      affectedRecords: [
        { action: "UPDATE", collection: "attendance", recordId: "audit-atomic-attendance" },
        { action: "UPDATE", collection: "charges", recordId: "fee-a" }
      ],
      actorUid: "director-a", actorName: "Director A", actorRole: "director",
      occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:04:00.000Z", recordType: "auditLogs"
    });
  }));
  const updateAuditBatch = writeBatch(director);
  updateAuditBatch.update(doc(director, "schoolDataFresh2027/attendance/records/audit-atomic-attendance"), { status: "Absent", _auditEventId: "audit-update" });
  updateAuditBatch.set(doc(director, "schoolDataFresh2027/auditLogs/records/audit-update"), {
    action: "UPDATE", collection: "attendance", recordId: "audit-atomic-attendance", auditId: "audit-update",
    actorUid: "director-a", actorName: "Director A", actorRole: "director",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:01:00.000Z", recordType: "auditLogs"
  });
  await assertSucceeds(updateAuditBatch.commit());
  const deleteAuditBatch = writeBatch(director);
  deleteAuditBatch.delete(doc(director, "schoolDataFresh2027/attendance/records/audit-atomic-attendance"));
  deleteAuditBatch.set(doc(director, "schoolDataFresh2027/auditLogs/records/audit-delete"), {
    action: "DELETE", collection: "attendance", recordId: "audit-atomic-attendance", auditId: "audit-delete",
    actorUid: "director-a", actorName: "Director A", actorRole: "director",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:02:00.000Z", recordType: "auditLogs"
  });
  await assertSucceeds(deleteAuditBatch.commit());
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/auditLogs/records/audit-spoof"), {
    action: "CREATE", collection: "students", recordId: "STU-FAKE", auditId: "spoof-audit-id",
    actorUid: "principal-a", actorName: "Principal A", actorRole: "principal",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:00:00.000Z", recordType: "auditLogs"
  }));
  const failedAtomicBatch = writeBatch(principal);
  failedAtomicBatch.set(doc(principal, "schoolDataFresh2027/attendance/records/audit-should-not-commit"), { admissionNo: "A-001", className: "Class 5", status: "Present", _auditEventId: "audit-invalid" });
  failedAtomicBatch.set(doc(principal, "schoolDataFresh2027/auditLogs/records/audit-invalid"), {
    action: "CREATE", collection: "attendance", recordId: "different-record-id", auditId: "audit-invalid",
    actorUid: "principal-a", actorName: "Principal A", actorRole: "principal",
    occurredAt: serverTimestamp(), occurredAtLocal: "2026-12-30T12:00:00.000Z", recordType: "auditLogs"
  });
  await assertFails(failedAtomicBatch.commit());
  const notCommitted = await assertSucceeds(getDoc(doc(principal, "schoolDataFresh2027/attendance/records/audit-should-not-commit")));
  assert.equal(notCommitted.exists(), false, "a rejected audit must roll back the business mutation in the same batch");
  console.log("Firestore and Storage authorization tests passed: student/parent academic and linked-child finance isolation, teacher class scope, staff attendance manager limits, teacher photo ownership, Director finance access and append-only Director audit access.");
} finally {
  await env.cleanup();
}
