import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";

const projectId = "demo-mj-school";
const directorUid = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const teacherUid = "teacher-test-user";
const parentUid = "parent-test-user";
const accountantUid = "accountant-test-user";
let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile("firestore.rules", "utf8") }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, "users", directorUid), {
      role: "director", active: true, assignedClasses: [], assignedSubjects: []
    });
    await setDoc(doc(db, "users", teacherUid), {
      role: "teacher", active: true,
      assignedClasses: ["Class 1"], assignedSubjects: ["English"]
    });
    await setDoc(doc(db, "users", parentUid), {
      role: "parent", active: true, admissionNo: "ADM-001",
      assignedClasses: [], assignedSubjects: []
    });
    await setDoc(doc(db, "users", accountantUid), {
      role: "accountant", active: true,
      assignedClasses: [], assignedSubjects: []
    });
    await setDoc(doc(db, "students", "ADM-001"), {
      admissionNo: "ADM-001", className: "Class 1"
    });
    await setDoc(doc(db, "students", "ADM-002"), {
      admissionNo: "ADM-002", className: "Class 2"
    });
    await setDoc(doc(db, "fees", "ADM-001"), {
      admissionNo: "ADM-001", balance: 500
    });
    await setDoc(doc(db, "fees", "ADM-002"), {
      admissionNo: "ADM-002", balance: 900
    });
    await setDoc(doc(db, "schoolData/students/records/ADM-001"), {
      admissionNo: "ADM-001", studentName: "Own Child", className: "Class 1"
    });
    await setDoc(doc(db, "schoolData/students/records/ADM-002"), {
      admissionNo: "ADM-002", studentName: "Other Child", className: "Class 2"
    });
    await setDoc(doc(db, "schoolData/classRoster/records/ADM-001"), {
      admissionNo: "ADM-001", studentName: "Own Child", className: "Class 1"
    });
    await setDoc(doc(db, "schoolData/classRoster/records/ADM-002"), {
      admissionNo: "ADM-002", studentName: "Other Child", className: "Class 2"
    });
    await setDoc(doc(db, "schoolData/attendance/records/ATT-001"), {
      admissionNo: "ADM-001", className: "Class 1", date: "2026-12-13"
    });
    await setDoc(doc(db, "schoolData/attendance/records/ATT-002"), {
      admissionNo: "ADM-002", className: "Class 2", date: "2026-12-13"
    });
    await setDoc(doc(db, "schoolData/charges/records/CHG-001"), {
      admissionNo: "ADM-001", amount: 500
    });
    await setDoc(doc(db, "schoolData/charges/records/CHG-002"), {
      admissionNo: "ADM-002", amount: 900
    });
    await setDoc(doc(db, "schoolData/charges/records/CHG-LEGACY"), {
      adm: "ADM-001", amount: 250
    });
  });
});

after(async () => {
  await env.cleanup();
});

test("Director can access canonical school records", async () => {
  const db = env.authenticatedContext(directorUid).firestore();
  await assertSucceeds(getDoc(doc(db, "schoolData/students/records/ADM-001")));
  await assertSucceeds(setDoc(doc(db, "schoolData/students/records/ADM-002"), {
    admissionNo: "ADM-002", studentName: "Test"
  }));
});

test("teacher is limited to assigned-class legacy student records", async () => {
  const db = env.authenticatedContext(teacherUid).firestore();
  await assertFails(getDoc(doc(db, "students/ADM-001")));
  await assertFails(getDoc(doc(db, "students/ADM-002")));
  await assertFails(setDoc(doc(db, "students/ADM-002"), {
    admissionNo: "ADM-002", className: "Class 1"
  }));
  await assertSucceeds(setDoc(doc(db, "attendance/ATT-001"), {
    admissionNo: "ADM-001", className: "Class 1", date: "2026-12-13"
  }));
  await assertFails(setDoc(doc(db, "attendance/ATT-002"), {
    admissionNo: "ADM-002", className: "Class 2", date: "2026-12-13"
  }));
  await assertFails(getDoc(doc(db, "schoolData/students/records/ADM-001")));
  await assertSucceeds(getDoc(doc(db, "schoolData/classRoster/records/ADM-001")));
  await assertFails(getDoc(doc(db, "schoolData/classRoster/records/ADM-002")));
});

test("parent can read only their own legacy fee record", async () => {
  const db = env.authenticatedContext(parentUid).firestore();
  await assertSucceeds(getDoc(doc(db, "students/ADM-001")));
  await assertFails(getDoc(doc(db, "students/ADM-002")));
  await assertSucceeds(getDoc(doc(db, "fees/ADM-001")));
  await assertFails(getDoc(doc(db, "fees/ADM-002")));
  await assertFails(getDoc(doc(db, "fees/OTHER-001")));
  await assertFails(setDoc(doc(db, "fees/ADM-001"), {
    admissionNo: "ADM-001", balance: 0
  }));
  await assertFails(setDoc(doc(db, "payments/PAY-001"), {
    admissionNo: "ADM-001", amount: 500
  }));
  await assertFails(getDoc(doc(db, "schoolData/fees/records/ADM-001")));
});

test("unauthenticated and unknown-collection access is denied", async () => {
  const db = env.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "schoolData/students/records/ADM-001")));
  await assertFails(getDoc(doc(db, "unknownCollection/record-1")));
});


test("teacher can query only attendance in assigned classes", async () => {
  const db = env.authenticatedContext(teacherUid).firestore();
  const ownClass = query(collection(db, "schoolData", "attendance", "records"), where("className", "==", "Class 1"));
  const otherClass = query(collection(db, "schoolData", "attendance", "records"), where("className", "==", "Class 2"));
  await assertSucceeds(getDocs(ownClass));
  await assertFails(getDocs(otherClass));
  await assertFails(getDocs(collection(db, "schoolData", "attendance", "records")));
});

test("parent can query only canonical records for their own admission number", async () => {
  const db = env.authenticatedContext(parentUid).firestore();
  const ownStudents = query(collection(db, "schoolData", "students", "records"), where("admissionNo", "==", "ADM-001"));
  const ownRoster = query(collection(db, "schoolData", "classRoster", "records"), where("admissionNo", "==", "ADM-001"));
  const otherStudents = query(collection(db, "schoolData", "students", "records"), where("admissionNo", "==", "ADM-002"));
  const ownCharges = query(collection(db, "schoolData", "charges", "records"), where("admissionNo", "==", "ADM-001"));
  const ownLegacyCharges = query(collection(db, "schoolData", "charges", "records"), where("adm", "==", "ADM-001"));
  await assertSucceeds(getDocs(ownStudents));
  await assertSucceeds(getDocs(ownRoster));
  await assertFails(getDocs(otherStudents));
  await assertSucceeds(getDocs(ownCharges));
  await assertSucceeds(getDocs(ownLegacyCharges));
  await assertFails(getDocs(collection(db, "schoolData", "charges", "records")));
  await assertFails(setDoc(doc(db, "schoolData/charges/records/CHG-001"), {
    admissionNo: "ADM-001", amount: 0
  }));
});

test("accountant can manage fee records but cannot change student profiles", async () => {
  const db = env.authenticatedContext(accountantUid).firestore();
  await assertSucceeds(getDocs(collection(db, "schoolData", "charges", "records")));
  await assertSucceeds(getDocs(collection(db, "schoolData", "payments", "records")));
  await assertFails(getDoc(doc(db, "schoolData/students/records/ADM-001")));
  await assertSucceeds(setDoc(doc(db, "schoolData/payments/records/PAY-001"), {
    admissionNo: "ADM-001", amount: 500, chargeId: "CHG-001"
  }));
  await assertFails(setDoc(doc(db, "schoolData/payments/records/PAY-001"), {
    admissionNo: "ADM-001", amount: 1, chargeId: "CHG-001"
  }));
  await assertFails(setDoc(doc(db, "schoolData/students/records/ADM-001"), {
    admissionNo: "ADM-001", studentName: "Changed"
  }));
});


test("teacher can create academic work only for assigned classes and subjects", async () => {
  const db = env.authenticatedContext(teacherUid).firestore();
  await assertSucceeds(setDoc(doc(db, "schoolData/homework/records/HW-001"), {
    className: "Class 1", subject: "English", instructions: "Read chapter 1"
  }));
  await assertFails(setDoc(doc(db, "schoolData/homework/records/HW-002"), {
    className: "Class 2", subject: "English", instructions: "Out of class"
  }));
  await assertFails(setDoc(doc(db, "schoolData/homework/records/HW-003"), {
    className: "Class 1", subject: "Mathematics", instructions: "Unassigned subject"
  }));
  await assertSucceeds(setDoc(doc(db, "schoolData/exams/records/EX-001"), {
    admissionNo: "ADM-001", className: "Class 1", subject: "English", marks: 80, maxMarks: 100
  }));
  await assertFails(setDoc(doc(db, "schoolData/exams/records/EX-002"), {
    admissionNo: "ADM-002", className: "Class 2", subject: "English", marks: 80, maxMarks: 100
  }));
});


test("teacher can query the minimal class roster but not full student profiles", async () => {
  const db = env.authenticatedContext(teacherUid).firestore();
  const ownRoster = query(collection(db, "schoolData", "classRoster", "records"), where("className", "==", "Class 1"));
  const otherRoster = query(collection(db, "schoolData", "classRoster", "records"), where("className", "==", "Class 2"));
  await assertSucceeds(getDocs(ownRoster));
  await assertFails(getDocs(otherRoster));
  await assertFails(getDocs(collection(db, "schoolData", "students", "records")));
});
