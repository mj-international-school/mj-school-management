import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, serverTimestamp, runTransaction } from "firebase/firestore";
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
    await setDoc(doc(db, "users/teacher-a"), { role: "teacher", active: true, assignedClasses: ["Class 5"], assignedSubjects: ["Maths"] });
    await setDoc(doc(db, "users/teacher-b"), { role: "teacher", active: true, assignedClasses: ["Class 6"], assignedSubjects: ["Science"] });
    await setDoc(doc(db, "users/principal-a"), { role: "principal", active: true });
    await setDoc(doc(db, "users/vice-principal-a"), { role: "vice_principal", active: true });
    await setDoc(doc(db, "users/director-a"), { role: "director", active: true });
    await setDoc(doc(db, "schoolDataFresh2027/rolePermissions/records/settings"), {
      roles: {
        student: { fees: { view: true } },
        teacher: { attendance: { view: true, add: true }, staff: { view: true } },
        principal: { attendance: { add: true } },
        vice_principal: { attendance: { add: true } }
      },
      users: {
        "student-b": { fees: { view: false } }
      }
    });
    await setDoc(doc(db, "schoolDataFresh2027/students/records/A-001"), { admissionNo: "A-001", studentName: "Student A", className: "Class 5" });
    await setDoc(doc(db, "schoolDataFresh2027/students/records/B-002"), { admissionNo: "B-002", studentName: "Student B", className: "Class 5" });
    await setDoc(doc(db, "schoolDataFresh2027/charges/records/fee-a"), { admissionNo: "A-001", amount: 1000 });
    await setDoc(doc(db, "schoolDataFresh2027/charges/records/fee-b"), { admissionNo: "B-002", amount: 1200 });
    await setDoc(doc(db, "schoolDataFresh2027/payments/records/payment-a"), { admissionNo: "A-001", amount: 250 });
    await setDoc(doc(db, "schoolDataFresh2027/payments/records/payment-b"), { admissionNo: "B-002", amount: 350 });
    await setDoc(doc(db, "schoolDataFresh2027/discounts/records/discount-a"), { admissionNo: "A-001", amount: 10, discountType: "percent" });
    await setDoc(doc(db, "schoolDataFresh2027/discounts/records/discount-b"), { admissionNo: "B-002", amount: 15, discountType: "percent" });
    await setDoc(doc(db, "schoolDataFresh2027/attendance/records/class5-a"), { className: "Class 5", admissionNo: "A-001", studentName: "Student A" });
    await setDoc(doc(db, "schoolDataFresh2027/attendance/records/class6-a"), { className: "Class 6", admissionNo: "C-003", status: "Present" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/teacher-1"), { staffId: "teacher-1", staffCategory: "Teacher", userId: "teacher-a" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/teacher-2"), { staffId: "teacher-2", staffCategory: "Teacher", userId: "teacher-b" });
    await setDoc(doc(db, "schoolDataFresh2027/staff/records/principal-1"), { staffId: "principal-1", staffCategory: "Principal" });
    await setDoc(doc(db, "schoolDataFresh2027/otherStaff/records/driver-1"), { staffId: "driver-1", designation: "Driver" });
  });

  console.log("TEST deny-by-default role access");
  const ungrantedPrincipal = env.authenticatedContext("principal-a").firestore();
  await assertFails(getDoc(doc(ungrantedPrincipal, "schoolDataFresh2027/charges/records/fee-a")));
  await assertFails(getDoc(doc(ungrantedPrincipal, "schoolDataFresh2027/attendance/records/class5-a")));

  console.log("TEST student own fee access");
  const student = env.authenticatedContext("student-a").firestore();
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/charges/records/fee-a")));
  await assertFails(getDoc(doc(student, "schoolDataFresh2027/charges/records/fee-b")));
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/payments/records/payment-a")));
  await assertFails(getDoc(doc(student, "schoolDataFresh2027/payments/records/payment-b")));
  await assertSucceeds(getDoc(doc(student, "schoolDataFresh2027/discounts/records/discount-a")));
  await assertFails(getDoc(doc(student, "schoolDataFresh2027/discounts/records/discount-b")));

  console.log("TEST teacher late arrival half-day attendance capture");
  const teacherAttendance = env.authenticatedContext("teacher-a").firestore();
  await assertSucceeds(setDoc(doc(teacherAttendance, "schoolDataFresh2027/staffAttendance/records/teacher-1-20122026"), {
    id: "teacher-1", staffId: "teacher-1", staffUid: "teacher-a", staffName: "Teacher One",
    staffCategory: "Teacher", date: "20122026", arrival: "103000", lateMinutes: 75,
    arrivalPhotoUrl: "https://example.test/arrival.jpg", arrivalPhotoPath: "schoolSettings/staffAttendance/teacher-1/20122026/arrival/arrival.jpg",
    arrivalCapturedAt: serverTimestamp(), updatedAt: serverTimestamp(), status: "Half Day",
    recordType: "staffAttendance", markedBy: "teacher-a"
  }));
  console.log("TEST teacher assigned class scope");
  const teacher = env.authenticatedContext("teacher-a").firestore();
  await assertSucceeds(getDoc(doc(teacher, "schoolDataFresh2027/attendance/records/class5-a")));
  await assertFails(getDoc(doc(teacher, "schoolDataFresh2027/attendance/records/class6-a")));
  await assertSucceeds(getDoc(doc(teacher, "schoolDataFresh2027/staff/records/teacher-1")));
  await assertFails(getDoc(doc(teacher, "schoolDataFresh2027/staff/records/teacher-2")));

  console.log("TEST principal staff attendance scope");
  const principal = env.authenticatedContext("principal-a").firestore();
  await assertSucceeds(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/teacher-1-18122026"), {
    staffId: "teacher-1", staffName: "Teacher One", staffCategory: "Teacher", date: "18122026", recordType: "staffAttendance"
  }));
  await assertSucceeds(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/driver-1-18122026"), {
    staffId: "driver-1", staffName: "Driver One", staffCategory: "Driver", date: "18122026", recordType: "staffAttendance"
  }));
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/staffAttendance/records/principal-1-18122026"), {
    staffId: "principal-1", staffName: "Principal One", staffCategory: "Principal", date: "18122026", recordType: "staffAttendance"
  }));

  console.log("TEST explicit permission overrides");
  const noViewStudent = env.authenticatedContext("student-b").firestore();
  await assertFails(getDoc(doc(noViewStudent, "schoolDataFresh2027/charges/records/fee-b")));

  console.log("TEST Vice Principal explicit attendance grant");
  const vicePrincipal = env.authenticatedContext("vice-principal-a").firestore();
  await assertSucceeds(setDoc(doc(vicePrincipal, "schoolDataFresh2027/staffAttendance/records/teacher-1-19122026"), {
    staffId: "teacher-1", staffName: "Teacher One", staffCategory: "Teacher", date: "19122026", recordType: "staffAttendance"
  }));
  await assertFails(setDoc(doc(vicePrincipal, "schoolDataFresh2027/staffAttendance/records/principal-1-19122026"), {
    staffId: "principal-1", staffName: "Principal One", staffCategory: "Principal", date: "19122026", recordType: "staffAttendance"
  }));

  console.log("TEST ungranted writes are denied");
  await assertFails(setDoc(doc(teacher, "schoolDataFresh2027/students/records/teacher-new"), {
    className: "Class 5", admissionNo: "A-001", status: "Present"
  }));
  await assertFails(setDoc(doc(principal, "schoolDataFresh2027/charges/records/principal-charge"), {
    admissionNo: "A-001", amount: 500
  }));
  await assertFails(setDoc(doc(student, "schoolDataFresh2027/charges/records/student-charge"), {
    admissionNo: "A-001", amount: 500
  }));

  console.log("TEST Director access");
  console.log("TEST teacher attendance photo ownership");
  const teacherStorage = env.authenticatedContext("teacher-a").storage();
  const principalStorage = env.authenticatedContext("principal-a").storage();
  const image = new Blob(["attendance-photo"], { type: "image/jpeg" });
  console.log("TEST Storage academic attachments deny by default");
  await assertFails(uploadBytes(storageRef(teacherStorage, "academicAttachments/lesson-1/file.jpg"), image, { contentType: "image/jpeg" }));
  await assertFails(uploadBytes(storageRef(principalStorage, "academicAttachments/lesson-2/file.jpg"), image, { contentType: "image/jpeg" }));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), "schoolDataFresh2027/rolePermissions/records/settings"), {
      roles: { teacher: { aiAcademics: { view: true, add: true } } }
    }, { merge: true });
  });
  await assertSucceeds(uploadBytes(storageRef(teacherStorage, "academicAttachments/lesson-3/file.jpg"), image, { contentType: "image/jpeg" }));
  await assertSucceeds(uploadBytes(storageRef(teacherStorage, "schoolSettings/staffAttendance/teacher-1/18122026/arrival/arrival.jpg"), image, { contentType: "image/jpeg" }));
  await assertFails(uploadBytes(storageRef(teacherStorage, "schoolSettings/staffAttendance/teacher-2/18122026/arrival/arrival.jpg"), image, { contentType: "image/jpeg" }));
  await assertSucceeds(uploadBytes(storageRef(principalStorage, "schoolSettings/staffAttendance/driver-1/18122026/arrival/arrival.jpg"), image, { contentType: "image/jpeg" }));
  await assertFails(uploadBytes(storageRef(principalStorage, "schoolSettings/staffAttendance/principal-1/18122026/arrival/arrival.jpg"), image, { contentType: "image/jpeg" }));

  const director = env.authenticatedContext("director-a").firestore();
  await assertSucceeds(getDoc(doc(director, "schoolDataFresh2027/charges/records/fee-b")));
  console.log("TEST exam mark data integrity");
  const examDirector = env.authenticatedContext("director-a").firestore();
  await assertSucceeds(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/valid-mark"), {
    examName: "Unit Test", className: "Class 5", admissionNo: "A-001",
    subject: "Maths", maxMarks: 100, marks: 75, resultStatus: "Draft"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/invalid-negative"), {
    examName: "Unit Test", className: "Class 5", admissionNo: "A-001",
    subject: "Maths", maxMarks: 100, marks: -1, resultStatus: "Draft"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/invalid-overmax"), {
    examName: "Unit Test", className: "Class 5", admissionNo: "A-001",
    subject: "Maths", maxMarks: 100, marks: 101, resultStatus: "Draft"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/invalid-zero-max"), {
    examName: "Unit Test", className: "Class 5", admissionNo: "A-001",
    subject: "Maths", maxMarks: 0, marks: 0, resultStatus: "Draft"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/invalid-class"), {
    examName: "Unit Test", className: "Class 6", admissionNo: "A-001",
    subject: "Maths", maxMarks: 100, marks: 75, resultStatus: "Draft"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/unknown-student"), {
    examName: "Unit Test", className: "Class 5", admissionNo: "UNKNOWN",
    subject: "Maths", maxMarks: 100, marks: 75, resultStatus: "Draft"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/examMarks/records/invalid-name"), {
    examName: "Unit Test", className: "Class 5", admissionNo: "A-001",
    studentName: "Wrong Student", subject: "Maths", maxMarks: 100, marks: 75, resultStatus: "Draft"
  }));
  console.log("TEST inventory transaction validation and immutable stock history");
  await assertSucceeds(setDoc(doc(examDirector, "schoolDataFresh2027/inventoryItems/records/PEN-01"), {
    sku: "PEN-01", itemName: "Pen", openingStock: 10
  }));
  const stockMovement = doc(examDirector, "schoolDataFresh2027/stockMovements/records/BILL-001-PEN-01");
  await assertSucceeds(runTransaction(examDirector, async tx => {
    const itemRef = doc(examDirector, "schoolDataFresh2027/inventoryItems/records/PEN-01");
    const itemSnap = await tx.get(itemRef);
    tx.update(itemRef, { stockBalanceInitialized: true, stockOnHand: 30 });
    tx.set(stockMovement, {
      sku: "PEN-01", transactionType: "Purchase", quantity: 20,
      unitCost: 5, unitPrice: 0, gstPercent: 5, discountAmount: 0,
      referenceId: "BILL-001", lineId: "PEN-01"
    });
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/stockMovements/records/BILL-UNPAIRED-PEN-01"), {
    sku: "PEN-01", transactionType: "Purchase", quantity: 1,
    unitCost: 5, unitPrice: 0, gstPercent: 5, discountAmount: 0,
    referenceId: "BILL-UNPAIRED", lineId: "PEN-01"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/stockMovements/records/BILL-002-PEN-01"), {
    sku: "PEN-01", transactionType: "Sale", quantity: 2,
    unitCost: 0, unitPrice: 0, gstPercent: 5, discountAmount: 0,
    referenceId: "BILL-002"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/stockMovements/records/BILL-003-PEN-01"), {
    sku: "PEN-01", transactionType: "Purchase", quantity: 2,
    unitCost: 5, unitPrice: 0, gstPercent: 125, discountAmount: 0,
    referenceId: "BILL-003"
  }));
  await assertFails(setDoc(doc(examDirector, "schoolDataFresh2027/stockMovements/records/BILL-004-PEN-01"), {
    sku: "PEN-01", transactionType: "Purchase", quantity: 2,
    unitCost: 5, unitPrice: 0, gstPercent: 5, discountAmount: 100,
    referenceId: "BILL-004"
  }));
  await assertFails(setDoc(stockMovement, {
    sku: "PEN-01", transactionType: "Purchase", quantity: 200,
    unitCost: 5, unitPrice: 0, gstPercent: 5, discountAmount: 0,
    referenceId: "BILL-001", lineId: "PEN-01"
  }));
  await assertFails(deleteDoc(stockMovement));
  console.log("Firestore and Storage authorization tests passed: deny-by-default, explicit student fee view, student isolation, teacher class scope, Principal and Vice Principal attendance grants, attendance photo ownership, academic attachment permission enforcement and Director access.");
} finally {
  await env.cleanup();
}
