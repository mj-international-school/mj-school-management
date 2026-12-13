import { readFile } from "node:fs/promises";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds
} from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc } from "firebase/firestore";

const projectId = "demo-mj-school";
const directorUid = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const teacherUid = "teacher-test-user";
const parentUid = "parent-test-user";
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
  await assertSucceeds(getDoc(doc(db, "students/ADM-001")));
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
