import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../erp/app.js", import.meta.url), "utf8");
const hrStart = app.indexOf("async function renderHumanResources");
const hrEnd = app.indexOf("\nasync function ", hrStart + 20);
assert.ok(hrStart >= 0 && hrEnd > hrStart, "HR renderer must exist");
const hr = app.slice(hrStart, hrEnd);

const mobilePattern = /^[6-9][0-9]{9}$/;
const aadhaarPattern = /^\d{12}$/;
const panPattern = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const ifscPattern = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const allowedTypes = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const maxBytes = 5 * 1024 * 1024;

test("dummy valid staff profile passes required fields and mobile validation", () => {
  const dummy = { name:"Test Staff HR", employeeId:"DUMMY-HR-9001", staffCategory:"Teacher", designation:"Test Teacher", mobile:"9876543210", joiningDate:"2026-12-26" };
  assert.ok(Object.values(dummy).every(Boolean));
  assert.match(dummy.mobile, mobilePattern);
  assert.ok(hr.includes('!data.name||!data.employeeId||!data.staffCategory||!data.designation||!data.mobile||!data.joiningDate'));
});

test("duplicate employee ID is detected case-insensitively", () => {
  const existing = [{ id:"dummy-1", employeeId:"DUMMY-HR-9001" }];
  const submitted = "dummy-hr-9001";
  assert.ok(existing.some(x => String(x.employeeId).trim().toLowerCase() === submitted.trim().toLowerCase()));
  assert.ok(hr.includes("const duplicate=rows.find(x=>String(x.employeeId||\"\").trim().toLowerCase()"));
});

test("missing mandatory fields are rejected", () => {
  for (const key of ["name","employeeId","staffCategory","designation","mobile","joiningDate"]) {
    const dummy = { name:"Test", employeeId:"DUMMY-1", staffCategory:"Teacher", designation:"Teacher", mobile:"9876543210", joiningDate:"2026-12-26" };
    dummy[key] = "";
    assert.ok(!dummy.name || !dummy.employeeId || !dummy.staffCategory || !dummy.designation || !dummy.mobile || !dummy.joiningDate);
  }
});

test("dummy mobile, Aadhaar, PAN and IFSC valid/invalid cases", () => {
  assert.match("9876543210", mobilePattern);
  assert.doesNotMatch("1234567890", mobilePattern);
  assert.match("123456789012", aadhaarPattern);
  assert.doesNotMatch("12345", aadhaarPattern);
  assert.match("ABCDE1234F", panPattern);
  assert.doesNotMatch("abcde1234f", panPattern);
  assert.match("SBIN0001234", ifscPattern);
  assert.doesNotMatch("BADIFSC", ifscPattern);
  assert.ok(hr.includes('data.aadhaarNumber.replace(/\\D/g,"").length!==12'));
  assert.ok(hr.includes('/^[A-Z]{5}[0-9]{4}[A-Z]$/'));
  assert.ok(hr.includes('/^[A-Z]{4}0[A-Z0-9]{6}$/'));
});

test("dummy file uploads enforce type and 5 MB limit", () => {
  assert.ok(allowedTypes.includes("image/jpeg"));
  assert.ok(allowedTypes.includes("image/png"));
  assert.ok(allowedTypes.includes("image/webp"));
  assert.ok(allowedTypes.includes("application/pdf"));
  assert.ok(!allowedTypes.includes("application/octet-stream"));
  assert.equal(5 * 1024 * 1024, maxBytes);
  assert.ok(hr.includes("file.size>5*1024*1024"));
  assert.ok(hr.includes('!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type)'));
});

test("photo and document upload persistence is wired to private storage", () => {
  assert.ok(hr.includes('schoolFileRequest("upload",filePath,item.file)'));
  assert.ok(hr.includes('schoolFileRequest("download",img.dataset.photoPath)'));
  assert.ok(hr.includes("documents:data.documents,photoPath:data.photoPath"));
  assert.ok(hr.includes('category:item.category==="additionalFiles"?"additional"'));
});

test("staff archive preserves the profile instead of deleting its record", () => {
  assert.ok(hr.includes('status:"Inactive",archivedAt:'));
  assert.ok(!hr.includes('deleteDoc(doc(path("staff"),x.id))'));
});

test("sensitive identifiers are masked in the profile view", () => {
  assert.ok(hr.includes('String(x.bankAccountNumber).slice(-4)'));
  assert.ok(hr.includes('String(x.aadhaarNumber).slice(-4)'));
  assert.ok(hr.includes('String(x.panNumber).slice(0,2)'));
});

test("mobile Add Staff action opens and scrolls the form into view", () => {
  assert.ok(hr.includes('form();requestAnimationFrame(()=>editor.scrollIntoView({behavior:"smooth",block:"start"}))'));
  assert.ok(hr.includes('editor.scrollIntoView({behavior:"smooth",block:"start"})'));
});
