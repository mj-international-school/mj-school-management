import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("erp/app.js", "utf8");
const docs = readFileSync("erp/documents-engine.js", "utf8");
const gateway = readFileSync("supabase/functions/school-file-gateway/index.ts", "utf8");
const firestore = readFileSync("firestore.rules", "utf8");
const indexes = readFileSync("firestore.indexes.json", "utf8");
const storage = readFileSync("storage.rules", "utf8");
const offline = readFileSync("erp/offline-store.js", "utf8");
const parent = readFileSync("erp/parent/parent.js", "utf8");
const accountProvisioning = readFileSync("supabase/functions/account-provisioning/index.ts", "utf8");

test("pilot uses the isolated fresh ERP namespace", () => {
  assert.match(app, /const ROOT="schoolDataFresh2027"/);
  assert.match(parent, /ROOT="schoolDataFresh2027"/);
  assert.doesNotMatch(app, /ROOT="schoolData"\s*[,;]/);
});

test("record retrieval paginates instead of silently stopping at one page", () => {
  assert.match(app, /async function getRows\(collectionName,max=80\)/);
  assert.match(app, /startAfter\(cursor\)/);
  assert.match(app, /limit\(pageSize\)/);
});

test("role permissions and module settings are read from Director-managed records", () => {
  assert.match(app, /rolePermissions.*records.*settings/s);
  assert.match(app, /moduleRegistry.*records.*settings/s);
  assert.match(app, /mergePermissionOverrides\(roleBase,matrix\.users\?\./);
});

test("Director deletion requires a typed confirmation and archives the original record first", () => {
  const start = app.indexOf("async function deleteRecord(");
  const end = app.indexOf("\nfunction exportCurrentRows", start);
  assert.ok(start >= 0 && end > start, "deleteRecord function is present");
  const body = app.slice(start, end);
  assert.match(body, /DELETE "\+id/);
  assert.match(body, /permanentDeletionArchive/);
  assert.ok(body.indexOf("permanentDeletionArchive") < body.indexOf("deleteDoc(recordRef)"), "snapshot is written before the atomic audited source deletion");
  assert.match(app, /async function deleteDoc\(ref\)[\s\S]*?batch\.delete\(ref\)[\s\S]*?batch\.set\(auditRef\(id\),auditPayload\("DELETE",ref,id\)\)[\s\S]*?batch\.commit\(\)/);
});

test("central documents use private gateway uploads and short-lived signed previews", () => {
  assert.match(app, /school-private-files/);
  assert.match(app, /school-file-gateway/);
  assert.match(docs, /schoolFileRequest\("upload",path,file\)/);
  assert.match(docs, /schoolFileRequest\("download",f\.path\)/);
  assert.match(docs, /file\.size>5\*1024\*1024/);
  assert.match(docs, /fileList\.length\+existingFiles\.length>10/);
  assert.match(gateway, /createSignedUrl\(path, 300\)/);
  assert.match(gateway, /school-documents/);
  assert.match(gateway, /Your Central Documents permission does not allow this action/);
});

test("private gateway verifies Firebase identity and active account before file operations", () => {
  assert.match(gateway, /jwtVerify\(firebaseToken/);
  assert.match(gateway, /user\.active !== true/);
  assert.match(gateway, /school-private-files/);
  assert.match(gateway, /operation === "delete"/);
  assert.match(gateway, /permissionAllowed\(settings, uid, role/);
});

test("backup validation checks integrity and restores only missing records", () => {
  assert.match(app, /algorithm:"SHA-256"/);
  assert.match(app, /Backup integrity check failed/);
  assert.match(app, /if\(existing\.exists\(\)\)return false/);
  assert.match(app, /Restore missing records/);
  assert.match(app, /Private uploaded files stored separately are not embedded/);
  assert.match(app, /permanentDeletionArchive/);
  assert.match(app, /Recycle Bin · deleted records/);
  assert.match(app, /tx\.set\(originalRef/);
  assert.match(app, /tx\.update\(archiveRef/);
});

test("new backups are password-encrypted and reject incorrect passwords", () => {
  assert.match(app, /MJ-ERP-ENCRYPTED-BACKUP/);
  assert.match(app, /AES-256-GCM/);
  assert.match(app, /PBKDF2-SHA-256/);
  assert.match(app, /iterations:310000/);
  assert.match(app, /Backup password is incorrect or the encrypted file is damaged/);
  assert.match(app, /at least 12 characters/);
});

test("validation centre provides live dummy Firebase and core CRUD diagnostics", () => {
  assert.match(app, /Test live Firebase dummy record/);
  assert.match(app, /Test Student \/ Staff \/ Fee CRUD/);
  assert.match(app, /MJIS-ERP-LIVE-FIREBASE-TEST/);
  assert.match(app, /MJIS-CORE-CRUD-TEST/);
  assert.match(app, /Temporary IDs:/);
});


test("validation centre reconciles current checks by stable unique screen IDs without losing evidence", () => {
  assert.match(app, /modulePermissionId\(m\[0\],m\[3\]\)/);
  assert.match(app, /const reconcileChecks=/);
  assert.match(app, /retiredChecks/);
  assert.match(app, /permissionChecks:reconcileChecks\(generatedPermission,v\.permissionChecks\)/);
  assert.match(app, /duplicateChecks:reconcileChecks\(generatedDuplicate,v\.duplicateChecks\)/);
});

test("approval workflow matches the actual transaction type, never the policy's own type", () => {
  assert.match(app, /actualTransactionType=String\(transactionType\|\|data\.transactionType/);
  assert.match(app, /policyMatches\(p,\{module:moduleName,transactionType:actualTransactionType,amount\}\)/);
  assert.doesNotMatch(app, /policyMatches\(p,\{module:moduleName,transactionType:p\.transactionType,amount\}\)/);
  assert.match(app, /const transactionType="Inventory sale"/);
  assert.match(app, /transactionType,amount\}\)\)/);
});

test("parent portal queries each child's records by linked admission number", () => {
  assert.match(parent, /admissionNos/);
  assert.match(parent, /where\(field,op\|\|"==",value\)/);
  assert.match(parent, /resultStatus\",\"Published\"/);
  assert.match(parent, /No students are linked to this parent account/);
});


test("parent accounts retain each linked child's class and section", () => {
  assert.ok(accountProvisioning.includes("children=linkedStudents.map"));
  assert.match(accountProvisioning, /childClassSections/);
  assert.match(accountProvisioning, /syncParentLinks/);
  assert.match(firestore, /childClassSections is list/);
});

test("parent portal notices are scoped to linked children and published audiences", () => {
  assert.match(firestore, /function parentCanReadNotice/);
  assert.match(firestore, /audience == 'All'/);
  assert.match(firestore, /audience == 'Class'/);
  assert.match(firestore, /audience == 'Student'/);
  assert.match(parent, /loadNoticeQuery/);
  assert.match(parent, /"audience","Class"/);
  assert.match(parent, /"audience","Student"/);
  assert.match(accountProvisioning, /studentIds:linkedStudent\.studentIds/);
  assert.match(accountProvisioning, /childClasses/);
  assert.match(indexes, /"collectionGroup": "notices"/);
});


test("parent portal displays dates in DD/MM/YYYY format", () => {
  assert.match(parent, /const dateText=/);
  assert.ok(parent.includes("slice(8,10)+\"/\"+s.slice(5,7)+\"/\"+s.slice(0,4)"));
});

test("offline queue rejects sensitive identity, bank and document payloads", () => {
  assert.match(offline, /operation\.sensitive===true/);
  assert.match(offline, /aadhaar\|aadhar\|pan\|bank\|accountNumber\|ifsc/);
});

test("Firestore and Storage default-deny unapproved access", () => {
  assert.match(storage, /allow read, write: if false/);
  assert.match(firestore, /function director\(\)/);
  assert.match(firestore, /permanentDeletionArchive/);
  assert.match(firestore, /function schoolPermission/);
});
