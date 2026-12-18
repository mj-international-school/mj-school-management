import {
  collection, doc, getDoc, getDocs, setDoc, deleteDoc, serverTimestamp,
  writeBatch, updateDoc, deleteField, query, where
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

// Canonical school records live at:
// schoolDataFresh2027/{collectionName}/records/{recordId}
// Keep the older top-level collections untouched.
const ALLOWED_COLLECTIONS = new Set([
  "students", "fees", "charges", "payments", "ledgerPayments", "discounts",
  "attendance", "teachers", "teacherProfiles", "teacherAttendance", "teacherLeaves", "leaveRequests", "otherStaff", "schoolHolidays", "studentClosures",
  "exams", "homework", "assessments", "assignments", "academicSyllabus", "academicResources", "examPlans", "examPapers", "examMarks", "examSchemes", "examReportDetails", "miscBills", "uniformPrices",
  "bookPrices", "otherChargeDefs", "payrollRecords", "otherStaffAttendance", "teacherAttendanceRequests", "adminAttendance", "schoolSettings"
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
  return collection(db, "schoolDataFresh2027", name, "records");
}
// Keep the original app field names (cls/adm) intact while adding stable,
// queryable access fields for the future least-privilege staff portal.
// These fields support class-scoped staff/student queries. Firestore rules must
// be published with the matching class, subject and permission checks.
function withAccessMetadata(data) {
  const out = { ...data };
  const className = out.className ?? out.cls;
  const admissionNo = out.admissionNo ?? out.adm;
  if (typeof className === "string" && className.trim()) out.className = className.trim();
  if (typeof admissionNo === "string" && admissionNo.trim()) out.admissionNo = admissionNo.trim();
  if (typeof out.subject === "string") out.subject = out.subject.trim();
  return out;
}

function assertActiveProfile(authContext) {
  if (!authContext?.user || authContext.profile?.active !== true ||
      !["director", "principal", "vice_principal", "teacher", "student"].includes(authContext.profile?.role)) {
    throw new Error("An active school account is required.");
  }
}
function assertDirector(authContext) {
  assertActiveProfile(authContext);
  if (authContext.profile.role !== "director") {
    throw new Error("Only the Director can use full school data management.");
  }
}

// Read-only least-privilege access for the future staff/student portal.
// Firestore rules must enforce the same filters; this method never falls back
// to an unfiltered collection read.
const STAFF_READ_COLLECTIONS = new Set(["students","attendance","exams","homework","assessments","assignments","academicSyllabus","academicResources","examPlans","examPapers","examMarks","examSchemes","examReportDetails","charges","payments","studentClosures","teachers","otherStaff","otherStaffAttendance","teacherAttendance","teacherAttendanceRequests","adminAttendance","schoolHolidays"]);
function classAliases(values) {
  return [...new Set((values || []).flatMap(value => {
    const v = String(value || "").trim();
    if (!v) return [];
    const plain = v.replace(/^Class\s+/i, "");
    return [v, plain, "Class " + plain];
  }))].slice(0, 30);
}
function scopedConstraints(name, profile, userUid) {
  const role = profile.role;
  if (role === "director" || role === "principal") return [];
  if (!STAFF_READ_COLLECTIONS.has(name)) throw new Error("This role cannot read that school module.");
  const classCollections = ["students","attendance","exams","homework","assessments","assignments","academicSyllabus","academicResources","examPlans","examPapers","examMarks","examSchemes","examReportDetails"];
  if (role === "student") {
    if (name === "studentClosures" || name === "schoolHolidays") return [];
    if (["homework","assignments","academicSyllabus","academicResources"].includes(name)) {
      if (!profile.className) throw new Error("Student account is missing its class. Contact the Director.");
      return [where("className", "in", classAliases([profile.className]))];
    }
    if (!["attendance","exams","assessments","examMarks","examReportDetails","charges","payments"].includes(name) || !profile.admissionNo) {
      throw new Error("Student account is missing its admission number.");
    }
    return [where("admissionNo", "==", String(profile.admissionNo))];
  }
  if (role === "teacher") {
    if (name === "studentClosures" || name === "schoolHolidays") return [];
    if (name === "adminAttendance") return [where("employeeUid", "==", userUid)];
    if (name === "leaveRequests") return [where("submittedBy", "==", userUid)];
    if (!classCollections.includes(name)) throw new Error("Teachers cannot read this school module.");
    const classes = classAliases(profile.assignedClasses || []);
    if (!classes.length) throw new Error("Teacher account needs at least one assigned class.");
    return [where("className", "in", classes)];
  }
  if (role === "vice_principal") {
    if (!["students","attendance","exams","homework","assessments","charges","payments","studentClosures","teachers","otherStaff","otherStaffAttendance","teacherAttendance","teacherAttendanceRequests","adminAttendance"].includes(name)) throw new Error("Vice Principals cannot read this module.");
    return [];
  }
  throw new Error("This role cannot read that school module.");
}

export function createSchoolDataStore(db, authContext) {
  assertActiveProfile(authContext);

  return {
    async getRolePermissions(role) { const snap = await getDoc(doc(db, "schoolDataFresh2027", "rolePermissions", "records", String(role))); return snap.exists() && Array.isArray(snap.data().modules) ? snap.data().modules : null; },
    async putRolePermissions(role, modules) { assertDirector(authContext); const roles = new Set(["principal","vice_principal","teacher","student"]); const allowed = new Set(["students","attendance","exams","homework","assessments","charges","payments","studentClosures","schoolHolidays","otherStaffAttendance","teacherAttendance","adminAttendance"]); if (!roles.has(role) || !Array.isArray(modules) || modules.some(x => !allowed.has(x))) throw new Error("Invalid role permissions."); await setDoc(doc(db,"schoolDataFresh2027","rolePermissions","records",role),{role,modules:[...new Set(modules)],updatedAt:new Date().toISOString(),updatedBy:authContext.user.uid}); return true; },
    // Scoped, read-only path for staff and student portals. No unfiltered fallback.
    async listScoped(name) {
      const constraints = scopedConstraints(name, authContext.profile, authContext.user.uid);
      const base = recordsCollection(db, name), role = authContext.profile.role;
      const classCollections = ["students","attendance","exams","homework","assessments","assignments","academicSyllabus","academicResources","examPlans","examPapers","examMarks","examSchemes","examReportDetails"];
      let queries = [];
      if ((role === "teacher" || role === "student") && classCollections.includes(name)) {
        const classes = classAliases(role === "teacher" ? authContext.profile.assignedClasses : [authContext.profile.className]);
        const published = role === "student" && ["assignments","academicResources"].includes(name) ? [where("status", "==", "Published")] : [];
        queries = [query(base, where("className", "in", classes), ...published), query(base, where("cls", "in", classes), ...published)];
      } else if (role === "student" && name === "examMarks") {
        const adm = String(authContext.profile.admissionNo || "");
        queries = [query(base, where("admissionNo", "==", adm), where("resultStatus", "==", "Published")), query(base, where("adm", "==", adm), where("resultStatus", "==", "Published"))];
      } else if (role === "student" && ["attendance","exams","assessments","examReportDetails","charges","payments"].includes(name)) {
        const adm = String(authContext.profile.admissionNo || "");
        queries = [query(base, where("admissionNo", "==", adm)), query(base, where("adm", "==", adm))];
      } else {
        queries = [constraints.length ? query(base, ...constraints) : query(base)];
      }
      const snapshots = await Promise.all(queries.map(q => getDocs(q))), rows = new Map();
      for (const snap of snapshots) for (const item of snap.docs) rows.set(item.id, { ...item.data(), id: item.id });
      return [...rows.values()];
    },

    async listMyLeaveRequests() {
      assertActiveProfile(authContext);
      const role = authContext.profile.role;
      if (!["principal","vice_principal","teacher"].includes(role)) throw new Error("Only active staff accounts can view staff leave applications.");
      const snap = await getDocs(query(recordsCollection(db, "leaveRequests"), where("submittedBy", "==", authContext.user.uid)));
      return snap.docs.map(item => ({ ...item.data(), id: item.id }));
    },
    async submitStaffLeaveRequest(data) {
      assertActiveProfile(authContext);
      const role = authContext.profile.role;
      if (!["principal","vice_principal","teacher"].includes(role)) throw new Error("Only active staff accounts can apply for leave.");
      const allowedTypes = ["Casual Leave","Sick Leave","Emergency Leave","Other"];
      const validDate = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T00:00:00Z"));
      if (!data || !allowedTypes.includes(data.leaveType) || !validDate(data.fromDate) || !validDate(data.toDate) || data.toDate < data.fromDate || typeof data.reason !== "string" || data.reason.trim().length < 5 || data.reason.trim().length > 1000) throw new Error("Enter a valid leave type, date range and reason (at least 5 characters).");
      const days = Math.round((Date.parse(data.toDate + "T00:00:00Z") - Date.parse(data.fromDate + "T00:00:00Z")) / 86400000) + 1;
      if (days < 1 || days > 90) throw new Error("A single leave request cannot exceed 90 calendar days.");
      const id = safeId("LEAVE-" + authContext.user.uid.slice(0,8) + "-" + Date.now());
      await setDoc(doc(recordsCollection(db, "leaveRequests"), id), {
        leaveType: data.leaveType, fromDate: data.fromDate, toDate: data.toDate, days,
        reason: data.reason.trim(), status: "Pending", submittedBy: authContext.user.uid,
        submittedByRole: role, submittedByName: String(authContext.profile.displayName || role),
        createdAt: new Date().toISOString(), _migrationUpdatedAt: serverTimestamp()
      });
      return id;
    },

    // Full collection access is intentionally Director-only.
    async list(name) {
      assertDirector(authContext);
      const snap = await getDocs(recordsCollection(db, name));
      const rows = snap.docs.map(item => ({ ...item.data(), id: item.id }));
      if (name === "teacherAttendance") {
        await Promise.all(snap.docs.map(async item => {
          const data = item.data();
          const patch = {};
          for (const field of ["inPhoto", "outPhoto"]) {
            if (typeof data[field] === "string" && data[field].length > 260000) {
              patch[field] = deleteField();
            }
          }
          if (Object.keys(patch).length) {
            await updateDoc(doc(recordsCollection(db, name), item.id), patch);
            const row = rows.find(value => value.id === item.id);
            if (row) for (const field of Object.keys(patch)) delete row[field];
          }
        }));
      }
      return rows;
    },

    async listPrincipalFeeRecords(name){
      assertActiveProfile(authContext);if(authContext.profile.role!=="principal")throw new Error("Only Principal can access fee registers.");
      const allowed=new Set(["fees","charges","payments","ledgerPayments","discounts","miscBills","uniformPrices","bookPrices","otherChargeDefs"]);if(!allowed.has(name))throw new Error("Invalid fee register.");
      const snap=await getDocs(recordsCollection(db,name));return snap.docs.map(x=>({...x.data(),id:x.id}));
    },
    async putPrincipalFeeRecord(name,id,data){
      assertActiveProfile(authContext);if(authContext.profile.role!=="principal")throw new Error("Only Principal can manage fee registers.");
      const allowed=new Set(["fees","charges","payments","ledgerPayments","discounts","miscBills","uniformPrices","bookPrices","otherChargeDefs"]);if(!allowed.has(name))throw new Error("Invalid fee register.");
      if(!data||typeof data!=="object"||Array.isArray(data))throw new Error("Fee data must be an object.");
      await setDoc(doc(recordsCollection(db,name),safeId(id)),{...withAccessMetadata(data),_updatedBy:authContext.user.uid,_updatedByRole:"principal",_migrationUpdatedAt:serverTimestamp()},{merge:true});return id;
    },
    async removePrincipalFeeRecord(name,id){
      assertActiveProfile(authContext);if(authContext.profile.role!=="principal")throw new Error("Only Principal can delete fee records.");
      const allowed=new Set(["fees","charges","payments","ledgerPayments","discounts","miscBills","uniformPrices","bookPrices","otherChargeDefs"]);if(!allowed.has(name))throw new Error("Invalid fee register.");
      await deleteDoc(doc(recordsCollection(db,name),safeId(id)));return true;
    },
    async putPrincipalRecord(name, id, data) {
      assertActiveProfile(authContext);
      if (!["principal","vice_principal"].includes(authContext.profile.role)) throw new Error("Only Principal or Vice Principal can save these school records.");
      const allowed = new Set(["students","attendance","exams","homework","assessments","charges","payments"]);
      if (!allowed.has(name)) throw new Error("The Principal cannot edit this module.");
      const recordId = safeId(id);
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Record data must be a JSON object.");
      await setDoc(doc(recordsCollection(db, name), recordId), {
        ...withAccessMetadata(data), _updatedBy: authContext.user.uid,
        _updatedByRole: authContext.profile.role, _migrationUpdatedAt: serverTimestamp()
      }, { merge: true });
      return recordId;
    },

    async put(name, id, data) {
      assertDirector(authContext);
      const recordId = safeId(id);
      if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error("Record data must be an object.");
      }
      await setDoc(doc(recordsCollection(db, name), recordId), {
        ...withAccessMetadata(data),
        _migrationUpdatedAt: serverTimestamp()
      }, { merge: true });
      return recordId;
    },


    async putStaffAssignment(data){
      assertActiveProfile(authContext);const role=authContext.profile.role;
      if(!["principal","vice_principal","teacher"].includes(role))throw new Error("Only Principal, Vice Principal or Teacher can submit assignments.");
      if(!data||typeof data.cls!=="string"||!data.cls.trim()||typeof data.subject!=="string"||!data.subject.trim()||typeof data.title!=="string"||!data.title.trim()||typeof data.details!=="string"||!data.details.trim()||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.assignedDate)||(data.dueDate&&(!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.dueDate)||data.dueDate<data.assignedDate)))throw new Error("Enter valid assignment details and dates.");
      const id=safeId("HW-"+Date.now()+"-"+authContext.user.uid.slice(0,8));
      await setDoc(doc(recordsCollection(db,"homework"),id),{...data,cls:data.cls.trim(),className:data.cls.trim(),subject:data.subject.trim(),title:data.title.trim(),details:data.details.trim(),teacher:String(authContext.profile.displayName||role),submittedBy:authContext.user.uid,submittedByRole:role,submittedByName:String(authContext.profile.displayName||role),createdAt:new Date().toISOString(),_migrationUpdatedAt:serverTimestamp()});
      return id;
    },
    async putClassStudentAttendance(data){
      assertActiveProfile(authContext);const role=authContext.profile.role;
      if(!["principal","vice_principal","teacher"].includes(role))throw new Error("Only Principal, Vice Principal or Teacher can mark class attendance.");
      if(!data||typeof data.adm!=="string"||!data.adm.trim()||typeof data.cls!=="string"||!data.cls.trim()||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.date)||!["Present","Absent","Late"].includes(data.status))throw new Error("Invalid student attendance details.");
      const id=safeId(data.date+"-"+data.adm);
      await setDoc(doc(recordsCollection(db,"attendance"),id),{adm:data.adm.trim(),name:String(data.name||""),studentName:String(data.name||""),cls:data.cls.trim(),className:data.cls.trim(),section:String(data.section||""),date:data.date,status:data.status,markedBy:authContext.user.uid,markedByName:String(authContext.profile.displayName||role),markedByRole:role,markedAt:new Date().toISOString(),_migrationUpdatedAt:serverTimestamp()},{merge:true});return id;
    },
    async putPrincipalStaffAttendance(id,data){
      assertActiveProfile(authContext);const role=authContext.profile.role;
      if(!["principal","vice_principal"].includes(role))throw new Error("Only Principal or Vice Principal can mark non-teaching staff attendance.");
      if(!data||data.staffId!==id||data.employeeRole!=="other_staff"||!["Driver","Office Staff","Support Staff","Sweeper","Security","Other"].includes(data.category)||!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||!["Present","Absent","Late","Leave"].includes(data.status))throw new Error("Invalid non-teaching staff attendance record.");
      const recordId=safeId(id+"-"+data.date);await setDoc(doc(recordsCollection(db,"otherStaffAttendance"),recordId),{...data,markedBy:authContext.user.uid,markedByRole:role,markedAt:new Date().toISOString(),_migrationUpdatedAt:serverTimestamp()},{merge:true});return recordId;
    },
    async putAdminSelfAttendance(data){
      assertActiveProfile(authContext);const role=authContext.profile.role;
      if(!["principal","vice_principal","teacher"].includes(role)||!data||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(data.date)||data.status!=="Present"||(!data.inTime&&!data.outTime)||(data.inTime&&!data.inPhoto)||(data.outTime&&!data.outPhoto))throw new Error("Attendance requires a valid date, time and matching photo.");
      const id=safeId(role.toUpperCase()+"-"+authContext.user.uid+"-"+data.date);
      await setDoc(doc(recordsCollection(db,"adminAttendance"),id),{...data,employeeUid:authContext.user.uid,employeeRole:role,markedBy:authContext.user.uid,markedByRole:role,markedAt:new Date().toISOString(),_migrationUpdatedAt:serverTimestamp()},{merge:true});return id;
    },
    async putTeacherAttendanceRequest(data){
      assertActiveProfile(authContext);const role=authContext.profile.role;
      if(!["principal","vice_principal"].includes(role)||!data||typeof data.teacherId!=="string"||!data.teacherId||!/^\d{4}-\d{2}-\d{2}$/.test(data.date)||!["Present","Absent","Late","Leave"].includes(data.status)||typeof data.reason!=="string"||data.reason.trim().length<5)throw new Error("Teacher attendance requires a valid teacher, date, status and reason.");
      const id=safeId(data.teacherId+"-"+data.date),now=new Date().toISOString();await setDoc(doc(recordsCollection(db,"teacherAttendance"),id),{teacherId:data.teacherId,date:data.date,status:data.status,inTime:String(data.inTime||""),outTime:String(data.outTime||""),enteredBy:authContext.user.uid,enteredByName:String(authContext.profile.displayName||role),enteredByRole:role,entryReason:data.reason.trim(),markedAt:now,_migrationUpdatedAt:serverTimestamp()},{merge:true});return id;
    },async listTeacherAttendanceRequests(){
      assertActiveProfile(authContext);if(authContext.profile.role!=="director")throw new Error("Only Director can review teacher attendance.");
      const snap=await getDocs(recordsCollection(db,"teacherAttendanceRequests"));return snap.docs.map(x=>({...x.data(),id:x.id}));
    },
    async reviewTeacherAttendanceRequest(id,decision,rejectionReason=""){
      assertActiveProfile(authContext);if(authContext.profile.role!=="director"||!["Approved","Rejected"].includes(decision))throw new Error("Only Director can approve or reject teacher attendance.");
      const ref=doc(recordsCollection(db,"teacherAttendanceRequests"),safeId(id)),snap=await getDocs(recordsCollection(db,"teacherAttendanceRequests")),req=snap.docs.find(x=>x.id===id)?.data();
      if(!req||req.status!=="Pending")throw new Error("Request is no longer pending.");if(decision==="Rejected"&&!String(rejectionReason).trim())throw new Error("Enter rejection reason.");
      await setDoc(ref,{status:decision,reviewedBy:authContext.user.uid,reviewedAt:new Date().toISOString(),rejectionReason:String(rejectionReason||"")},{merge:true});
      if(decision==="Approved")await setDoc(doc(recordsCollection(db,"teacherAttendance"),safeId(req.teacherId+"-"+req.date)),{teacherId:req.teacherId,date:req.date,status:req.status,inTime:req.inTime||"",outTime:req.outTime||"",enteredBy:req.submittedBy,enteredByRole:req.submittedByRole,entryReason:req.reason,directorApproved:true,approvedBy:authContext.user.uid,approvedAt:new Date().toISOString(),_migrationUpdatedAt:serverTimestamp()},{merge:true});return true;
    },

    async removePrincipalRecord(name, id) {
      assertActiveProfile(authContext);
      if (name !== "students" || !["principal","vice_principal"].includes(authContext.profile.role)) {
        throw new Error("Only Principal or Vice Principal can delete student records.");
      }
      await deleteDoc(doc(recordsCollection(db, name), safeId(id)));
      return true;
    },

    async remove(name, id) {
      assertDirector(authContext);
      await deleteDoc(doc(recordsCollection(db, name), safeId(id)));
    },

    async importLocalCollection(name, localStorageKey, idField = "id") {
      assertDirector(authContext);
      const target = recordsCollection(db, name);
      const raw = localStorage.getItem(localStorageKey);
      if (!raw) return { imported: 0, skipped: 0, reason: "No local data found." };
      let rows;
      try { rows = JSON.parse(raw); } catch { throw new Error("Local data is not valid JSON."); }
      if (!Array.isArray(rows)) throw new Error("Only list-based local data can be imported with this operation.");
      let imported = 0, skipped = 0, batch = writeBatch(db), pending = 0;
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row || typeof row !== "object" || Array.isArray(row)) { skipped++; continue; }
        const rawId = row?.[idField] ?? row?.admissionNo ?? row?.adm ?? row?.id ?? (localStorageKey + "-" + i);
        const recordId = safeId(rawId);
        batch.set(doc(target, recordId), {
          ...withAccessMetadata(row),
          _legacyStorageKey: localStorageKey,
          _migrationUpdatedAt: serverTimestamp()
        }, { merge: true });
        imported++; pending++;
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
