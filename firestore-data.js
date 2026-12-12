import {
  collection, doc, getDocs, setDoc, deleteDoc, serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// First migration phase: director-only cloud data access.
// Keep the legacy browser data intact until cloud verification is complete.
const ALLOWED_COLLECTIONS = new Set([
  "students", "fees", "charges", "payments", "ledgerPayments", "discounts",
  "attendance", "teachers", "teacherProfiles", "teacherAttendance", "teacherLeaves", "leaveRequests",
  "exams", "homework", "assessments", "miscBills", "uniformPrices",
  "bookPrices", "otherChargeDefs", "schoolSettings"
]);

function assertCollection(name) {
  if (!ALLOWED_COLLECTIONS.has(name)) throw new Error("Unsupported school data collection: " + name);
}
function safeId(value) {
  const id = String(value ?? "").trim();
  if (!id || id.includes("/") || id.length > 1500) throw new Error("A valid record ID is required.");
  return id;
}
function assertDirector(authContext) {
  if (!authContext?.user || authContext.profile?.active !== true ||
      authContext.profile?.role !== "director") {
    throw new Error("Only an active Director can use the initial migration tools.");
  }
}

export function createSchoolDataStore(db, authContext) {
  assertDirector(authContext);

  return {
    async list(name) {
      assertCollection(name);
      const snap = await getDocs(collection(db, "schoolData", name, "records"));
      return snap.docs.map(item => ({ ...item.data(), id: item.id }));
    },

    async put(name, id, data) {
      assertCollection(name);
      const recordId = safeId(id);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Record data must be an object.");
      }
      await setDoc(doc(db, "schoolData", name, "records", recordId), {
        ...data,
        _migrationUpdatedAt: serverTimestamp()
      }, { merge: true });
      return recordId;
    },

    async remove(name, id) {
      assertCollection(name);
      await deleteDoc(doc(db, "schoolData", name, "records", safeId(id)));
    },

    // Copies one selected browser-storage collection to Firestore.
    // It never deletes or overwrites the local browser copy.
    async importLocalCollection(name, localStorageKey, idField = "id") {
      assertCollection(name);
      const raw = localStorage.getItem(localStorageKey);
      if (!raw) return { imported: 0, skipped: 0, reason: "No local data found." };
      let rows;
      try { rows = JSON.parse(raw); } catch { throw new Error("Local data is not valid JSON."); }
      if (!Array.isArray(rows)) throw new Error("Only list-based local data can be imported with this operation.");
      let imported = 0, skipped = 0, batch = writeBatch(db), pending = 0;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== "object" || Array.isArray(row)) { skipped++; continue; }
        const rawId = row?.[idField] ?? row?.adm ?? row?.id ?? (localStorageKey + "-" + i);
        const recordId = safeId(rawId);
        batch.set(doc(db, "schoolData", name, "records", recordId), {
          ...row,
          _legacyStorageKey: localStorageKey,
          _migrationUpdatedAt: serverTimestamp()
        }, { merge: true });
        imported++; pending++;
        // Firestore permits at most 500 writes in one batch; stay below the limit.
        if (pending === 400) {
          await batch.commit();
          batch = writeBatch(db);
          pending = 0;
        }
      }
      if (pending) await batch.commit();
      return { imported, skipped };
    }
  };
}
