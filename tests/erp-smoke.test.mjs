import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultRolePermissions, mergePermissionOverrides, permissionAllowed } from "../erp/permission-engine.js";

const html = readFileSync("erp/index.html", "utf8");
const css = readFileSync("erp/styles.css", "utf8");
const app = readFileSync("erp/app.js", "utf8");
const rules = readFileSync("firestore.rules", "utf8");
const checks = [
  ["Principal, Vice Principal and Teacher receive Firestore-aligned default module permissions", (() => { const p=defaultRolePermissions("principal"), v=defaultRolePermissions("vice_principal"), t=defaultRolePermissions("teacher"); return permissionAllowed(p,"fees","view") && permissionAllowed(p,"staff","edit") && permissionAllowed(v,"attendance","add") && permissionAllowed(v,"schedules","edit") && permissionAllowed(t,"attendance","view") && permissionAllowed(t,"attendance","edit") && !permissionAllowed(t,"fees","view") && !permissionAllowed(v,"fees","view"); })()],
  ["Explicit role and user denials override default role permissions", (() => { const base=defaultRolePermissions("vice_principal"), role=mergePermissionOverrides(base,{attendance:{add:false}}), user=mergePermissionOverrides(role,{attendance:{view:false}}); return !permissionAllowed(role,"attendance","add") && !permissionAllowed(user,"attendance","view") && permissionAllowed(user,"attendance","edit"); })()],

  ["mobile viewport is configured", /name="viewport"[^>]*width=device-width/.test(html)],
  ["ERP loads its module application", /src="app\.js/.test(html)],
  ["mobile and tablet breakpoints exist", /@media\s*\(max-width:\s*950px\)/.test(css) && /@media\s*\(max-width:\s*650px\)/.test(css)],
  ["mobile navigation layout exists", css.includes(".menu-open") && css.includes("#nav")],
  ["ERP uses isolated fresh data namespace", app.includes('const ROOT="schoolDataFresh2027"')],
  ["health monitor is wired to Director navigation", app.includes("ERP Health & Monitoring") && app.includes("renderErpHealthMonitor")],
  ["health monitor uses read-only operational checks", app.includes("Read-only operational health checks")],
  ["validation centre has safe in-memory simulation suite", app.includes("function runSafeErpSimulations") && app.includes("Run safe simulations") && app.includes("no live records were written")],
  ["backup includes SHA-256 integrity", app.includes('algorithm:"SHA-256"') && app.includes("crypto.subtle.digest")],
  ["backup restore requires validation preview", app.includes("Validate backup & preview") && app.includes("Validate this selected file before restoring.")],
  ["backup restore skips existing records", app.includes("if(existing.exists())return false")],
  ["backup restore uses transactions to prevent overwrite races", app.includes("return runTransaction(db,async tx=>")],
  ["backup export paginates large collections", app.includes("async function getAllRows") && app.includes("startAfter(cursor)")],
  ["backup includes leave-lock protection data", app.includes('"staffLeaveLocks","leavePolicies"')],
  ["student attendance has a dashboard and individual student history views", app.includes('id="attendanceDashboardTab"') && app.includes('id="attendanceStudentTab"') && app.includes("function dashboardView()") && app.includes("function studentView()")],
  ["student attendance distinguishes Add from Edit permission", app.includes('!can("attendance","edit")') && app.includes('!can("attendance","add")')],
  ["student attendance dashboard treats unmarked students as pending, not absent", app.includes("Pending means no student attendance record exists for today.")],
  ["Proxy attendance has separate check-in and check-out actions", app.includes('el("saIn").hidden=false;el("saOut").hidden=false') && app.includes('y?"📷 Proxy check in":"📷 Check in"') && app.includes('y?"📷 Proxy check out":"📷 Check out"')],
  ["Proxy check-in and check-out require staff selection, reason and photo", app.includes('if(proxy&&!reason)throw Error("Reason is mandatory for proxy attendance.")') && app.includes('const photo=await up(el("saPhoto").files[0],id,date,proxy?"proxy-"+kind:kind)')],
  ["Proxy attendance stores actual check-in and check-out times", app.includes('data.checkInAt=now.toISOString();data.checkInTime=t;data.checkInPhoto=photo') && app.includes('data.checkOutAt=now.toISOString();data.checkOutTime=t;data.checkOutPhoto=photo')],
  ["Proxy recorder name is automatically sourced from signed-in account", app.includes("const actorName=String(profile?.displayName") && app.includes("proxyName=actorName") && app.includes("proxyByName:actorName")],
  ["Proxy recorder name is read-only", app.includes("Recorded by (signed-in user)") && app.includes("readonly")],
  ["Self identity is displayed separately from proxy staff selection", app.includes('id="saSelfIdentity"') && app.includes('id="saStaffWrap" hidden')],
  ["Self attendance is bound to the authenticated staff profile", app.includes("let selfStaff=activeStaff.find(p=>sameUid(p)||sameId(p))") && app.includes("const p=proxy?pick():selfStaff,date=el(\"saDate\").value") && app.includes("data.staffUid=user.uid")],
  ["Staff selector is hidden during self attendance", app.includes('id="saStaffWrap" hidden') && app.includes('el("saStaffWrap").hidden=!y')],
  ["Only Director, Principal and Vice Principal can use proxy attendance", app.includes("const canProxy=isDirector||isLeadership") && app.includes("!allowed||!canProxy")],
  ["Principal and Vice Principal cannot proxy-mark leadership attendance", app.includes("p.staffCategory,p.role,p.designation,p.position,p.staffType") && rules.includes("function managerCanMarkStaff")],
  ["Firestore permits authenticated Principal and Vice Principal self attendance", rules.includes("let selfStaff = currentRole in ['principal','vice_principal','teacher'] && ownStaffAccount(staffId, staffData)")],
  ["Firestore blocks attendance on active leave dates", rules.includes("function staffLeaveLocked") && rules.includes("!staffLeaveLocked")],
  ["Director override requires absent status and reason", rules.includes("function directorAbsentOverride") && rules.includes("overrideReason is string")],
];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  console.log("PASS", name);
}
console.log(`ERP browser/security smoke checks passed: ${checks.length}`);
