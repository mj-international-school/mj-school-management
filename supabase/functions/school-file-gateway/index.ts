import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, importPKCS8, SignJWT, jwtVerify } from "npm:jose@5";

const FIREBASE_PROJECT_ID = "mj-international-sch";
const FIREBASE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const BUCKET = "school-private-files"; // Private bucket accessed only by this server-side gateway.
const DIRECTOR_BOOTSTRAP_UID = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const ALLOWED_ORIGINS = new Set(["https://www.mjinterschool.co.in", "https://mjinterschool.co.in", "https://mj-international-school.github.io"]);
const cors = {
  "Access-Control-Allow-Origin": "https://www.mjinterschool.co.in",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function responseHeaders(request: Request) {
  const origin = request.headers.get("Origin") || "";
  return { ...cors, "Access-Control-Allow-Origin": ALLOWED_ORIGINS.has(origin) ? origin : "https://www.mjinterschool.co.in", "Vary": "Origin" };
}
function reply(status: number, body: unknown, request?: Request) {
  return new Response(JSON.stringify(body), { status, headers: request ? responseHeaders(request) : cors });
}

function firestoreValue(value: any): any {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return value.doubleValue;
  if ("timestampValue" in value) return value.timestampValue;
  if ("mapValue" in value) {
    return Object.fromEntries(Object.entries(value.mapValue.fields || {}).map(([k, v]) => [k, firestoreValue(v)]));
  }
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(firestoreValue);
  return null;
}

function firestoreFields(doc: any) {
  return Object.fromEntries(Object.entries(doc?.fields || {}).map(([k, v]) => [k, firestoreValue(v)]));
}

async function googleAccessToken() {
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("Firebase service account secret is missing");
  const account = JSON.parse(raw);
  if (!account.client_email || !account.private_key) throw new Error("Firebase service account secret is invalid");
  const key = await importPKCS8(account.private_key, "RS256");
  const now = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: "https://www.googleapis.com/auth/datastore" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" })
    .setIssuer(account.client_email)
    .setSubject(account.client_email)
    .setAudience("https://oauth2.googleapis.com/token")
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(key);
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error("Could not authenticate the school permission reader");
  const data = await response.json();
  return String(data.access_token || "");
}

async function getFirestoreDocument(path: string, accessToken: string) {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Could not read the current school permission record");
  return firestoreFields(await response.json());
}

async function findStudentByAdmissionNo(admissionNo: string, accessToken: string) {
  const parent = `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/schoolDataFresh2027/students`;
  const response = await fetch(`https://firestore.googleapis.com/v1/${parent}:runQuery`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: "records" }],
        where: {
          fieldFilter: {
            field: { fieldPath: "admissionNo" },
            op: "EQUAL",
            value: { stringValue: admissionNo },
          },
        },
        limit: 1,
      },
    }),
  });
  if (!response.ok) throw new Error("Could not resolve the linked student record");
  const results = await response.json();
  const document = Array.isArray(results) ? results.find((item: any) => item.document)?.document : null;
  return document ? firestoreFields(document) : null;
}

async function findStaffByIdentifier(staffId: string, accessToken: string) {
  // Staff IDs are business identifiers (for example, 0001), not guaranteed
  // to be Firestore document IDs. Resolve both the legacy direct-document
  // layout and records whose Firestore document IDs were generated separately.
  const direct = await getFirestoreDocument(`schoolDataFresh2027/staff/records/${staffId}`, accessToken);
  if (direct) return direct;

  const parent = `projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/schoolDataFresh2027/staff`;
  for (const fieldName of ["staffId", "employeeId", "staffID", "employeeID", "loginId", "loginID"]) {
    const response = await fetch(`https://firestore.googleapis.com/v1/${parent}:runQuery`, {
      method: "POST",
      headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: "records" }],
          where: {
            fieldFilter: {
              field: { fieldPath: fieldName },
              op: "EQUAL",
              value: { stringValue: staffId },
            },
          },
          limit: 2,
        },
      }),
    });
    if (!response.ok) throw new Error("Could not resolve the staff master record");
    const results = await response.json();
    const documents = Array.isArray(results) ? results.filter((item: any) => item.document).map((item: any) => item.document) : [];
    if (documents.length > 1) throw new Error("Duplicate staff identifiers found. Ask the Director to correct the Staff master.");
    if (documents.length === 1) return firestoreFields(documents[0]);
  }
  return null;
}

function permissionModule(folder: string) {
  if (folder === "academicAttachments" || folder === "academic-work") return "aiAcademics";
  if (folder === "school-documents") return "schoolDocuments";
  if (folder === "staff") return "staff";
  if (folder === "schoolSettings") return "schoolDetails";
  return null;
}

function defaultPermission(role: string, module: string, action: string) {
  return role === "director" ||
    (role === "principal" && ["students", "fees", "income", "attendance", "aiAcademics", "exams", "staff", "leaveRequests", "holidays", "inventory", "reports"].includes(module) && ["view", "add", "edit"].includes(action)) ||
    (role === "vice_principal" && ["students", "attendance", "aiAcademics", "exams", "leaveRequests", "holidays", "reports"].includes(module) && ["view", "add", "edit"].includes(action)) ||
    (["principal", "vice_principal", "teacher"].includes(role) && module === "academicAttachments" && action === "delete") ||
    (role === "teacher" && (
      (["students", "attendance", "aiAcademics", "exams", "leaveRequests", "holidays"].includes(module) && action === "view") ||
      (["students", "attendance", "aiAcademics", "exams", "leaveRequests"].includes(module) && action === "add") ||
      (["attendance", "aiAcademics", "exams"].includes(module) && action === "edit")
    )) ||
    (role === "student" && ["aiAcademics", "exams", "holidays"].includes(module) && action === "view");
}

function permissionAllowed(settings: any, uid: string, role: string, module: string, action: string) {
  if (role === "director") return true;
  const userValue = settings?.users?.[uid]?.[module]?.[action];
  const roleValue = settings?.roles?.[role]?.[module]?.[action];
  const explicit = typeof userValue === "boolean" ? userValue : roleValue;
  if (module === "schoolDetails" && action === "view") return true;
  if (module === "aiAcademics" && action === "delete" && ["principal", "vice_principal", "teacher"].includes(role)) return typeof explicit === "boolean" ? explicit : true;
  if (["feeStructures", "feeDiscounts", "studentTransportFees"].includes(module) && role === "principal" && ["view", "add"].includes(action)) {
    return typeof explicit === "boolean" ? explicit : true;
  }
  return typeof explicit === "boolean" ? explicit : defaultPermission(role, module, action);
}

function validPath(path: unknown) {
  if (typeof path !== "string" || path.length === 0 || path.length > 700) return false;
  // Reject encoded separators/traversal and control characters before handing
  // the path to the Storage API. Paths are opaque object keys, not URLs.
  if (path.includes("\\") || /[\x00-\x1f\x7f]/.test(path) || path.startsWith("/") || path.includes("..")) return false;
  if (/%(?:2f|5c|2e)/i.test(path)) return false;
  const parts = path.split("/");
  return parts.every((part) => part.length > 0 && part !== "." && part !== "..");
}

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin") || "";
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return new Response("Origin not allowed", { status: 403, headers: { "Vary": "Origin" } });
  }
  if (request.method === "OPTIONS") return new Response("ok", { headers: responseHeaders(request) });
  const respond = (status: number, body: unknown) => reply(status, body, request);
  if (request.method !== "POST") return respond(405, { error: "POST required" });
  try {
    const authorization = request.headers.get("Authorization") || "";
    const firebaseToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!firebaseToken) return respond(401, { error: "Firebase sign-in required" });
    const { payload } = await jwtVerify(firebaseToken, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });
    const uid = String(payload.sub || "");
    if (!uid) return respond(401, { error: "Invalid Firebase user" });

    const body = await request.json();
    const { operation, bucket, path, contentType, fileBase64 } = body;
    if (bucket !== BUCKET || !["upload", "download", "delete"].includes(operation) || !validPath(path)) {
      return respond(400, { error: "Invalid file request" });
    }
    const folder = path.split("/")[0];
    const module = permissionModule(folder);
    if (!module) return respond(403, { error: "This file category is not enabled" });
    const parts = path.split("/");
    const isAcademicAttachment = (folder === "academicAttachments" && parts.length === 3) || (folder === "academic-work" && parts.length === 4 && ["homework","classwork","assignments","holidayHomework","academicResources"].includes(parts[1]));
    const isStaffAttendance = folder === "schoolSettings" && path.startsWith("schoolSettings/staffAttendance/") && parts.length === 6;
    const isStaffProfile = folder === "staff" && parts.length === 3;
    const isCentralDocument = folder === "school-documents" && parts.length === 3;
    const isSchoolArtwork = folder === "schoolSettings" && !path.startsWith("schoolSettings/staffAttendance/");
    if (!isAcademicAttachment && !isStaffAttendance && !isSchoolArtwork && !isStaffProfile && !isCentralDocument) return respond(400, { error: "File path does not match an approved school storage path" });

    const accessToken = await googleAccessToken();
    const user = await getFirestoreDocument(`users/${uid}`, accessToken);
    if (!user || user.active !== true) return respond(403, { error: "School account is inactive" });
    // The ERP client normalizes legacy staff accounts from their staff category.
    // Apply the same normalization here: otherwise a Teacher stored as role="staff"
    // can sign in successfully but the attendance-photo gateway rejects the upload.
    const storedRole = String(user.role || "").trim().toLowerCase().replace(/[_-]+/g, " ");
    const staffCategory = String(user.staffCategory || user.designation || user.category || user.staffType || "").trim().toLowerCase().replace(/[_-]+/g, " ");
    const role = storedRole === "staff"
      ? (staffCategory === "teacher" ? "teacher" : staffCategory === "principal" ? "principal" : staffCategory === "vice principal" ? "vice_principal" : staffCategory === "other staff" ? "other_staff" : "staff")
      : storedRole === "vice principal" ? "vice_principal" : storedRole;
    const action = operation === "upload" ? "add" : operation === "delete" ? "delete" : "view";
    const settings = await getFirestoreDocument("schoolDataFresh2027/rolePermissions/records/settings", accessToken) || {};
    const isDirector = uid === DIRECTOR_BOOTSTRAP_UID || role === "director";
    if (isCentralDocument) {
      if (!isDirector && !permissionAllowed(settings, uid, role, "schoolDocuments", action)) {
        return respond(403, { error: "Your Central Documents permission does not allow this action" });
      }
      if (operation === "download" || operation === "delete") {
        const record = await getFirestoreDocument(`schoolDataFresh2027/schoolDocuments/records/${parts[1]}`, accessToken);
        const attachments = Array.isArray(record?.attachments) ? record.attachments : [];
        if (!record || !attachments.some((item: any) => item && item.path === path)) {
          return respond(404, { error: "This file is not linked to an active central document record" });
        }
      }
      if (operation === "upload" && (typeof fileBase64 !== "string" || fileBase64.length > 7_000_000 || !["image/jpeg", "image/png", "image/webp", "application/pdf"].includes(String(contentType || "")))) {
        return respond(413, { error: "Central document files must be JPG, PNG, WEBP or PDF and no larger than 5 MB" });
      }
    }
    // Match storage.rules: academic attachments are limited to Director,
    // Principal, Vice Principal and Teacher accounts. Student overrides must
    // never grant access to this storage path.
    if (isAcademicAttachment && !isDirector) {
      const staffAcademicAccess = ["principal", "vice_principal", "teacher"].includes(role) &&
        permissionAllowed(settings, uid, role, "aiAcademics", action);
      const studentRead = operation === "download" && ["student", "parent"].includes(role) && ["academic-work", "academicAttachments"].includes(folder) && permissionAllowed(settings, uid, role, "aiAcademics", "view");
      if (studentRead) {
        const attachmentKey = folder === "academic-work" ? parts[1] + "--" + parts[2] : parts[1];
        const separator = attachmentKey.indexOf("--");
        const postCollection = separator > 0 ? attachmentKey.slice(0, separator) : "";
        const postId = separator > 0 ? attachmentKey.slice(separator + 2) : "";
        if (!["homework","classwork","assignments","holidayHomework","academicResources"].includes(postCollection) || !postId) return respond(403, { error: "Invalid academic attachment reference" });
        const post = await getFirestoreDocument(`schoolDataFresh2027/${postCollection}/records/${postId}`, accessToken);
        if (!post || post.status !== "Published") return respond(403, { error: "This learning attachment is not published" });
        const admissionNo = String(user.admissionNo || user.admissionNumber || user.studentAdmissionNo || user.studentAdmissionNumber || user.childAdmissionNo || user.linkedAdmissionNo || "");
        if (!admissionNo) return respond(403, { error: "No linked student admission number is configured for this account" });
        const linkedRecordId = String(user.studentRecordId || user.studentId || "");
        const student = (linkedRecordId ? await getFirestoreDocument(`schoolDataFresh2027/students/records/${linkedRecordId}`, accessToken) : null) ||
          await findStudentByAdmissionNo(admissionNo, accessToken);
        if (!student || String(student.admissionNo || "") !== admissionNo) return respond(403, { error: "Linked student record was not found" });
        const studentClass = String(student.officeClassAllotted || student.className || student.allocatedClass || "");
        const studentSection = String(student.officeSectionAllotted || student.section || student.allocatedSection || "A");
        const sameClass = studentClass.toLowerCase().replace(/^class\s*/, "") === String(post.className || "").toLowerCase().replace(/^class\s*/, "");
        const sameSection = studentSection === String(post.section || "A");
        if (!sameClass || !sameSection) return respond(403, { error: "This attachment is not assigned to the linked student's class and section" });
      } else if (!staffAcademicAccess) {
        return respond(403, { error: "The Director-managed academic attachment permission does not allow this action" });
      }
    }
    if (isSchoolArtwork && operation !== "download" && !isDirector) {
      return respond(403, { error: "Only the Director can change school identity artwork" });
    }
    if (operation === "upload" && (isSchoolArtwork || isStaffAttendance || isStaffProfile)) {
      const mime = String(contentType || "");
      const acceptedMime = isStaffProfile ? /^(image\/(png|jpeg|webp)|application\/pdf)$/.test(mime) : /^image\/(png|jpeg|webp)$/.test(mime);
      if (!acceptedMime || typeof fileBase64 !== "string") {
        return respond(400, { error: isStaffProfile ? "Staff documents must be PNG, JPG, WEBP or PDF" : "School artwork and attendance photos must be PNG, JPG or WEBP images" });
      }
      // Base64 length alone is only an approximation; enforce the exact
      // decoded byte limit before passing data to Supabase Storage.
      if (fileBase64.length > 7_000_000) {
        return respond(413, { error: "School artwork and attendance photos must be under 5 MB" });
      }
      let imageBytes: Uint8Array;
      try {
        imageBytes = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0));
      } catch {
        return respond(400, { error: "Image data is not valid base64" });
      }
      if (imageBytes.byteLength >= 5 * 1024 * 1024) {
        return respond(413, { error: "School artwork and attendance photos must be under 5 MB" });
      }
    }
    if (operation === "upload" && isAcademicAttachment &&
        (typeof fileBase64 !== "string" || fileBase64.length > 21_000_000)) {
      return respond(413, { error: "Academic attachments must be 15 MB or smaller" });
    }

    if (isStaffProfile) {
      const staffId = parts[1];
      const staff = await findStaffByIdentifier(staffId, accessToken);
      if (!staff) return respond(403, { error: "Staff record not found" });
      const allowed = isDirector || permissionAllowed(settings, uid, role, "staff", operation === "download" ? "view" : operation === "delete" ? "delete" : "add") || (operation === "upload" && permissionAllowed(settings, uid, role, "staff", "edit"));
      if (!allowed) return respond(403, { error: "Your staff profile document permission does not allow this action" });
    }

    if (isStaffAttendance) {
      const parts = path.split("/");
      const staffId = parts[2];
      const staff = await getFirestoreDocument(`schoolDataFresh2027/staff/records/${staffId}`, accessToken);
      if (!staff) return respond(403, { error: "Staff record not found" });
      const email = typeof payload.email === "string" ? payload.email : "";
      const linkedTeacher = role === "teacher" &&
        (staffId === uid || staff.userId === uid || staff.uid === uid || staff.authUid === uid ||
         staff.authUID === uid || staff.userUid === uid || staff.authUserId === uid ||
         user.staffId === staffId || user.staffID === staffId || user.staff_id === staffId ||
         user.employeeId === staffId || user.employeeID === staffId || user.employee_id === staffId ||
         user.loginId === staffId || (!!email && staff.email === email));
      const manager = isDirector || ["principal", "vice_principal"].includes(role);
      const managerCanMark = isDirector || (manager && !["Principal", "Vice Principal"].includes(String(staff.staffCategory || "")));
      const canRead = manager || linkedTeacher;
      const canWrite = isDirector || managerCanMark || linkedTeacher;
      if (operation === "download" && !canRead) return respond(403, { error: "Not permitted to view this staff attendance photo" });
      if (operation === "upload" && !canWrite) return respond(403, { error: "Not permitted to upload this staff attendance photo" });
      if (operation === "delete" && !isDirector) return respond(403, { error: "Only the Director can delete staff attendance photos" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const serviceKey = secretKeys.default;
    if (!supabaseUrl || !serviceKey) return respond(503, { error: "Supabase storage gateway is not configured" });
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    if (operation === "upload") {
      if (typeof fileBase64 !== "string" || fileBase64.length > 28_000_000) {
        return respond(413, { error: "File is missing or exceeds the upload limit" });
      }
      const bytes = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0));
      const result = await admin.storage.from(BUCKET).upload(path, bytes, {
        contentType: String(contentType || "application/octet-stream"),
        upsert: false,
      });
      if (result.error) return respond(400, { error: result.error.message });
      return respond(200, { path: result.data.path, bucket: BUCKET });
    }
    if (operation === "delete") {
      const result = await admin.storage.from(BUCKET).remove([path]);
      if (result.error) return respond(400, { error: result.error.message });
      return respond(200, { deleted: true });
    }
    const result = await admin.storage.from(BUCKET).createSignedUrl(path, 300);
    if (result.error) return respond(404, { error: result.error.message });
    return respond(200, { signedUrl: result.data.signedUrl, expiresIn: 300 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed";
    const status = /JWT|token|Firebase sign-in|Invalid Firebase user/i.test(message) ? 401 : 500;
    return respond(status, { error: status === 401 ? message : "The file service could not complete the request" });
  }
});
