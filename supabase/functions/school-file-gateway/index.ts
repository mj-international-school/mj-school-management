import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const FIREBASE_PROJECT_ID = "mj-international-sch";
const FIREBASE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const BUCKETS = new Set(["student-photos", "staff-photos", "attendance-photos", "student-documents", "staff-documents", "school-identity", "academic-attachments", "purchase-bills"]);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: cors });
}

async function firebaseProfile(token: string) {
  const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    audience: FIREBASE_PROJECT_ID,
  });
  if (!payload.sub) throw new Error("Firebase token has no user ID");
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${payload.sub}`;
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error("Could not verify the active school user profile");
  const doc = await response.json();
  const fields = doc.fields || {};
  const value = (name: string) => fields[name]?.stringValue ?? fields[name]?.booleanValue ?? null;
  if (value("active") !== true) throw new Error("School account is inactive");
  return { uid: payload.sub, role: String(value("role") || ""), admissionNo: String(value("admissionNo") || ""), staffId: String(value("staffId") || "") };
}

function canAccess(role: string, operation: string, bucket: string, path: string, uid: string) {
  if (!BUCKETS.has(bucket) || !path || path.includes("..") || path.startsWith("/") || path.length > 700) return false;
  if (role === "director") return true;
  if (bucket === "school-identity") return operation === "download";
  if (bucket === "academic-attachments") return ["principal", "vice_principal", "teacher"].includes(role) && ["upload", "download"].includes(operation);
  if (bucket === "attendance-photos") {
    if (role === "teacher") return path.split("/").includes(uid) && ["upload", "download"].includes(operation);
    return ["principal", "vice_principal"].includes(role) && ["upload", "download"].includes(operation);
  }
  if (bucket === "student-photos" || bucket === "student-documents") return ["principal", "vice_principal"].includes(role) && ["upload", "download"].includes(operation);
  if (bucket === "staff-photos" || bucket === "staff-documents") return ["principal"].includes(role) && ["upload", "download"].includes(operation);
  if (bucket === "purchase-bills") return role === "principal" && ["upload", "download"].includes(operation);
  return false;
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (request.method !== "POST") return reply(405, { error: "POST required" });
  try {
    const auth = request.headers.get("Authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token) return reply(401, { error: "Firebase sign-in required" });
    const user = await firebaseProfile(token);
    const body = await request.json();
    const { operation, bucket, path, contentType, fileBase64 } = body;
    if (!["upload", "download", "delete"].includes(operation) || !canAccess(user.role, operation, bucket, path, user.uid)) {
      return reply(403, { error: "This account is not permitted to access this file" });
    }
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) return reply(503, { error: "Storage gateway is not configured by the project owner" });
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    if (operation === "upload") {
      if (typeof fileBase64 !== "string" || fileBase64.length > 12_000_000) return reply(413, { error: "File is missing or exceeds the upload limit" });
      const bytes = Uint8Array.from(atob(fileBase64), (c) => c.charCodeAt(0));
      const result = await admin.storage.from(bucket).upload(path, bytes, { contentType: String(contentType || "application/octet-stream"), upsert: true });
      if (result.error) return reply(400, { error: result.error.message });
      return reply(200, { path: result.data.path, bucket });
    }
    if (operation === "delete") {
      const result = await admin.storage.from(bucket).remove([path]);
      if (result.error) return reply(400, { error: result.error.message });
      return reply(200, { deleted: true });
    }
    const result = await admin.storage.from(bucket).createSignedUrl(path, 300);
    if (result.error) return reply(404, { error: result.error.message });
    return reply(200, { signedUrl: result.data.signedUrl, expiresIn: 300 });
  } catch (error) {
    return reply(401, { error: error instanceof Error ? error.message : "Authentication failed" });
  }
});
