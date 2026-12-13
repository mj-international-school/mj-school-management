import {
  collection, doc, getDocs, setDoc, deleteDoc, serverTimestamp,
  runTransaction, query, where, writeBatch
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Canonical school records live at:
// schoolData/{collectionName}/records/{recordId}
// Keep the older top-level collections untouched.
const ALLOWED_COLLECTIONS = new Set([
  "students", "classRoster", "fees", "charges", "payments", "ledgerPayments", "discounts",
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
function recordsCollection(db, name) {
  assertCollection(name);
  return collection(db, "schoolData", name, "records");
}
function assertDirector(authContext) {
  if (!authContext?.user || authContext.profile?.active !== true ||
      authContext.profile?.role !== "director") {
    throw new Error("Only an active Director can use the initial migration tools.");
  }
}

function localRows(localStorageKey, parsed, idField) {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Local data must be a list or a supported settings object.");
  }
  if (localStorageKey === "classFees") {
    return [{ [idField]: "feeStructure", classFees: parsed }];
  }
  if (localStorageKey === "numberCounters") {
    return [{ [idField]: "numberCounters", counters: parsed }];
  }
  throw new Error("This local settings object needs a reviewed migration mapping.");
}

function legacyRecordId(name, row, idField) {
  let rawId = row?.[idField] ?? row?.admissionNo ?? row?.adm ?? row?.id;
  if (rawId == null || String(rawId).trim() === "") {
    if (name === "attendance" && row?.adm && row?.date) {
      rawId = "ATT-" + row.adm + "-" + row.date;
    } else if (name === "exams" && row?.adm && row?.exam && row?.subject) {
      rawId = "EX-" + row.adm + "-" + row.exam + "-" + row.subject;
    }
  }
  return safeId(rawId);
}

function normalizeLegacyRecord(name, row) {
  if (name === "students") {
    const normalized = {
      ...row,
      admissionNo: row.admissionNo ?? row.adm,
      studentName: row.studentName ?? row.name,
      className: row.className ?? row.cls
    };
    // Photos/scans were stored as base64 in browser storage. Do not push them
    // into Firestore documents (1 MiB document limit); retain originals locally.
    for (const field of ["studentPhoto","fatherPhoto","motherPhoto","aadhaarPhoto","birthCertPhoto","previousTcPhoto"]) {
      delete normalized[field];
    }
    return normalized;
  }
  if (["charges", "payments", "ledgerPayments", "discounts", "fees"].includes(name)) {
    return { ...row, admissionNo: row.admissionNo ?? row.adm };
  }
  if (name === "attendance" || name === "exams") {
    return { ...row, admissionNo: row.admissionNo ?? row.adm, className: row.className ?? row.cls };
  }
  return row;
}

export function createSchoolDataStore(db, authContext) {
  if (!authContext?.user || authContext.profile?.active !== true) {
    throw new Error("An active school account is required.");
  }

  return {
    async list(name) {
      const snap = await getDocs(recordsCollection(db, name));
      return snap.docs.map(item => ({ ...item.data(), id: item.id }));
    },

    // Role dashboards must use a constrained query. Firestore rules reject
    // unfiltered collection reads for teachers and parents.
    async listWhere(name, field, operator, value) {
      const allowedOperators = new Set(["==", "in"]);
      if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(field) || !allowedOperators.has(operator)) {
        throw new Error("Unsupported scoped query.");
      }
      const base = recordsCollection(db, name);
      const snap = await getDocs(query(base, where(field, operator, value)));
      return snap.docs.map(item => ({ ...item.data(), id: item.id }));
    },

    async put(name, id, data) {
      const recordId = safeId(id);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Record data must be an object.");
      }
      await setDoc(doc(recordsCollection(db, name), recordId), {
        ...data,
        _migrationUpdatedAt: serverTimestamp()
      }, { merge: true });
      return recordId;
    },

    // Keep a deliberately minimal roster separate from the confidential student
    // file so teachers never need access to identity/certificate information.
    async syncClassRoster() {
      assertDirector(authContext);
      const source = await getDocs(recordsCollection(db,"students"));
      let batch = writeBatch(db), pending = 0, written = 0;
      for (const item of source.docs) {
        const data = item.data();
        const admissionNo = String(data.admissionNo || data.adm || item.id).trim();
        const className = String(data.className || data.class || data.cls || "").trim();
        if (!admissionNo || !className) continue;
        const rosterRef = doc(recordsCollection(db,"classRoster"),safeId(admissionNo));
        batch.set(rosterRef,{
          admissionNo,
          studentName:String(data.studentName || data.name || ""),
          className,
          section:String(data.section || ""),
          rollNo:String(data.rollNo || data.roll || ""),
          updatedAt:new Date().toISOString(),
          _migrationUpdatedAt:serverTimestamp()
        },{merge:true});
        pending++; written++;
        if (pending === 400) {
          await batch.commit();
          batch = writeBatch(db);
          pending = 0;
        }
      }
      if (pending) await batch.commit();
      return {scanned:source.size,rosterRecordsWritten:written};
    },

    async putStudent(data) {
      const recordId = safeId(data?.admissionNo);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Student data must be an object.");
      }
      const studentRef = doc(recordsCollection(db, "students"), recordId);
      const rosterRef = doc(recordsCollection(db, "classRoster"), recordId);
      const roster = {
        admissionNo: recordId,
        studentName: String(data.studentName || ""),
        className: String(data.className || data.class || ""),
        section: String(data.section || ""),
        rollNo: String(data.rollNo || ""),
        updatedAt: new Date().toISOString()
      };
      await runTransaction(db, async transaction => {
        transaction.set(studentRef, {...data,_migrationUpdatedAt:serverTimestamp()},{merge:true});
        transaction.set(rosterRef, {...roster,_migrationUpdatedAt:serverTimestamp()},{merge:true});
      });
      return recordId;
    },

    async remove(name, id) {
      await deleteDoc(doc(recordsCollection(db, name), safeId(id)));
    },

    // Atomically create an invoice only if it does not already exist.
    // Firestore retries the transaction on concurrent writes to the same invoice.
    async putIfAbsent(name, id, data) {
      const recordId = safeId(id);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Record data must be an object.");
      }
      const ref = doc(recordsCollection(db, name), recordId);
      return runTransaction(db, async transaction => {
        const existing = await transaction.get(ref);
        if (existing.exists()) return false;
        transaction.set(ref, {
          ...data,
          _migrationUpdatedAt: serverTimestamp()
        });
        return true;
      });
    },

    // Inspect a browser-storage collection without changing local or cloud data.
    // Existing cloud IDs and duplicate local IDs are reported and never overwritten.
    async auditLocalCollection(name, localStorageKey, idField = "id") {
      assertDirector(authContext);
      const target = recordsCollection(db, name);
      const raw = localStorage.getItem(localStorageKey);
      if (!raw) return { collection: name, localStorageKey, total: 0, valid: 0, invalid: 0, duplicateIds: [], alreadyInCloud: [], readyToImport: 0, reason: "No local data found." };
      let rows;
      try { rows = JSON.parse(raw); } catch { throw new Error("Local data is not valid JSON."); }
      rows = localRows(localStorageKey, rows, idField);
      const ids = [], invalidRows = [];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== "object" || Array.isArray(row)) { invalidRows.push(i); continue; }
        // Use stable source IDs or deterministic composite keys for legacy attendance/exams.
        try { ids.push({ index: i, id: legacyRecordId(name, row, idField) }); }
        catch { invalidRows.push(i); }
      }
      const counts = new Map();
      ids.forEach(item => counts.set(item.id, (counts.get(item.id) || 0) + 1));
      const duplicateIds = [...counts].filter(([, count]) => count > 1).map(([id]) => id);
      const cloud = await getDocs(target);
      const cloudIds = new Set(cloud.docs.map(item => item.id));
      const alreadyInCloud = [...new Set(ids.map(item => item.id).filter(id => cloudIds.has(id)))];
      const duplicateSet = new Set(duplicateIds);
      const cloudSet = new Set(alreadyInCloud);
      const readyToImport = ids.filter(item => !duplicateSet.has(item.id) && !cloudSet.has(item.id)).length;
      const photoFields = ["studentPhoto","fatherPhoto","motherPhoto","aadhaarPhoto","birthCertPhoto","previousTcPhoto"];
      const recordsWithPhotos = rows.filter(row => row && photoFields.some(field => Boolean(row[field]))).length;
      return {
        collection: name, localStorageKey, total: rows.length, valid: ids.length,
        invalid: invalidRows.length, invalidRowIndexes: invalidRows,
        duplicateIds, alreadyInCloud, readyToImport, recordsWithPhotos
      };
    },

    // Import only unambiguous records with stable IDs that do not already exist
    // in cloud. This is additive: it never merges over or deletes existing data.
    async importLocalCollection(name, localStorageKey, idField = "id") {
      assertDirector(authContext);
      const audit = await this.auditLocalCollection(name, localStorageKey, idField);
      if (audit.duplicateIds.length || audit.invalid) {
        throw new Error("Migration paused: review " + audit.invalid + " invalid row(s) and " +
          audit.duplicateIds.length + " duplicate ID(s) in the audit before importing.");
      }
      const raw = localStorage.getItem(localStorageKey);
      if (!raw) return { imported: 0, skipped: 0, audit };
      const parsed = JSON.parse(raw);
      const rows = localRows(localStorageKey, parsed, idField);
      const target = recordsCollection(db, name);
      let imported = 0, skipped = 0;
      for (const row of rows) {
        const recordId = legacyRecordId(name, row, idField);
        const normalized = normalizeLegacyRecord(name, row);
        // A transaction closes the audit/import race: a record created after
        // the audit is skipped rather than overwritten by this migration.
        const created = await runTransaction(db, async transaction => {
          const ref = doc(target, recordId);
          const existing = await transaction.get(ref);
          if (existing.exists()) return false;
          transaction.set(ref, {
            ...normalized,
            _legacyStorageKey: localStorageKey,
            _migrationUpdatedAt: serverTimestamp()
          });
          if (name === "students") {
            const rosterRef = doc(recordsCollection(db,"classRoster"),recordId);
            transaction.set(rosterRef,{
              admissionNo: recordId,
              studentName: String(normalized.studentName || ""),
              className: String(normalized.className || normalized.class || ""),
              section: String(normalized.section || ""),
              rollNo: String(normalized.rollNo || ""),
              updatedAt: new Date().toISOString(),
              _migrationUpdatedAt: serverTimestamp()
            },{merge:true});
          }
          return true;
        });
        if (created) imported++;
        else skipped++;
      }
      return { imported, skipped, audit };
    }
  };
}
