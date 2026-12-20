import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, importPKCS8, SignJWT, jwtVerify } from "npm:jose@5";

const FIREBASE_PROJECT_ID = "mj-international-sch";
const FIREBASE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const BUCKET = "school-private-files";
const DIRECTOR_BOOTSTRAP_UID = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: cors });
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

function permissionModule(folder: string) {
  if (folder === "academicAttachments") return "aiAcademics";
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
  return typeof path === "string" && path.length > 0 && path.length <= 700 &&
    !path.startsWith("/") && !path.includes("..") && !path.includes("\\") &&
    !path.split("/").some((part) => !part || part === "." || part === "..");
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return reply(405, { error: "POST required" });
  try {
    const authorization = request.headers.get("Authorization") || "";
    const firebaseToken = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!firebaseToken) return reply(401, { error: "Firebase sign-in required" });
    const { payload } = await jwtVerify(firebaseToken, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
      audience: FIREBASE_PROJECT_ID,
    });
    const uid = String(payload.sub || "");
    if (!uid) return reply(401, { error: "Invalid Firebase user" });

    const body = await request.json();
    const { operation, bucket, path, contentType, fileBase64 } = body;
    if (bucket !== BUCKET || !["upload", "download", "delete"].includes(operation) || !validPath(path)) {
      return reply(400, { error: "Invalid file request" });
    }
    const folder = path.split("/")[0];
    const module = permissionModule(folder);
    if (!module) return reply(403, { error: "This file category is not enabled" });
    const isAcademicAttachment = folder === "academicAttachments" && path.split("/").length === 2;
    const isStaffAttendance = folder === "schoolSettings" && path.startsWith("schoolSettings/staffAttendance/") && path.split("/").length === 6;
    const isSchoolArtwork = folder === "schoolSettings" && !path.startsWith("schoolSettings/staffAttendance/");
    if (!isAcademicAttachment && !isStaffAttendance && !isSchoolArtwork) return reply(400, { error: "File path does not match an approved school storage path" });

    const accessToken = await googleAccessToken();
    const user = await getFirestoreDocument(`users/${uid}`, accessToken);
    if (!user || user.active !== true) return reply(403, { error: "School account is inactive" });
    const role = String(user.role || "");
    const action = operation === "upload" ? "add" : operation === "delete" ? "delete" : "view";
    const settings = await getFirestoreDocument("schoolDataFresh2027/rolePermissions/records/settings", accessToken) || {};
    const isDirector = uid === DIRECTOR_BOOTSTRAP_UID || role === "director";
    if (isAcademicAttachment && !isDirector && !permissionAllowed(settings, uid, role, "aiAcademics", action)) {
      return reply(403, { error: "The Director-managed academic attachment permission does not allow this action" });
    }
    if (isSchoolArtwork && operation !== "download" && !isDirector) {
      return reply(403, { error: "Only the Director can change school identity artwork" });
    }
    if (isStaffAttendance && !isDirector) {
      // Until staff-link and manager-exclusion checks are implemented from canonical staff records,
      // non-Director access is denied rather than widening attendance-photo access.
      return reply(403, { error: "Attendance photo access is restricted pending staff-link verification" });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const serviceKey = secretKeys.default;
    if (!supabaseUrl || !serviceKey) return reply(503, { error: "Supabase storage gateway is not configured" });
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    if (operation === "upload") {
      if (typeof fileBase64 !== "string" || fileBase64.length > 28_000_000) {
        return reply(413, { error: "File is missing or exceeds the upload limit" });
      }
      const bytes = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0));
      const result = await admin.storage.from(BUCKET).upload(path, bytes, {
        contentType: String(contentType || "application/octet-stream"),
        upsert: true,
      });
      if (result.error) return reply(400, { error: result.error.message });
      return reply(200, { path: result.data.path, bucket: BUCKET });
    }
    if (operation === "delete") {
      const result = await admin.storage.from(BUCKET).remove([path]);
      if (result.error) return reply(400, { error: result.error.message });
      return reply(200, { deleted: true });
    }
    const result = await admin.storage.from(BUCKET).createSignedUrl(path, 300);
    if (result.error) return reply(404, { error: result.error.message });
    return reply(200, { signedUrl: result.data.signedUrl, expiresIn: 300 });
  } catch (error) {
    return reply(401, { error: error instanceof Error ? error.message : "Authentication failed" });
  }
});
