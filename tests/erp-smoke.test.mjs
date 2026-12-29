import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { defaultRolePermissions, mergePermissionOverrides, permissionAllowed } from "../erp/permission-engine.js";

const html = readFileSync("erp/index.html", "utf8");
const css = readFileSync("erp/styles.css", "utf8");
const app = readFileSync("erp/app.js", "utf8");
const rules = readFileSync("firestore.rules", "utf8");
const checks = [
  ["All built-in roles start with no automatic module permissions", (() => { return ["principal","vice_principal","teacher","other_staff","student","parent","accountant"].every(role => Object.keys(defaultRolePermissions(role)).length === 0); })()],
  ["Director-granted role permissions and per-user overrides are explicit", (() => { const role=mergePermissionOverrides(defaultRolePermissions("vice_principal"),{attendance:{view:true,add:true,edit:false}}), user=mergePermissionOverrides(role,{attendance:{view:false,edit:true}}); return permissionAllowed(role,"attendance","view") && permissionAllowed(role,"attendance","add") && !permissionAllowed(role,"attendance","edit") && !permissionAllowed(user,"attendance","view") && permissionAllowed(user,"attendance","edit"); })()],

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
  ["Proxy check-in and check-out are submitted as pending requests with evidence, not written directly to attendance", app.includes('requestType:"StaffProxyAttendance",status:"Pending"') && app.includes('id="saProxyAction"') && app.includes('id="saReasonWrap"') && !app.includes('id="saProxyTime"') && app.includes("A photo is required for proxy check-in and check-out.") && app.includes("It will count only after Director approval.")],
  ["Director can approve or reject proxy requests with a recorded decision", app.includes("Proxy Attendance Approval · Director Only") && app.includes('data-proxy-approve') && app.includes('data-proxy-reject') && app.includes("decisionByUid:user.uid")],
  ["Approved proxy check-in/out requests merge evidence into attendance and preserve operator identity", app.includes('proxyApprovalStatus:"Approved"') && app.includes("proxyBy:r.requestedByUid") && app.includes("proxyByLoginId:r.requestedByLoginId") && app.includes("record.checkInAt=r.eventAt") && app.includes("record.checkOutAt=r.eventAt")],
  ["Rejected proxy requests remain in history and do not create attendance", app.includes('status:"Rejected"') && app.includes("No attendance record was created.")],
  ["Proxy attendance date and event time are locked to the current day and submission time", app.includes("Self and proxy attendance are locked to today and the current time.") && app.includes("const p=pick(),date=today") && app.includes("eventAt=now.toISOString()") && app.includes("Proxy attendance date is locked to today.")],
  ["Self and proxy attendance date controls are locked for every staff role", app.includes('el("saDate").disabled=true') && app.includes('el("saDate").min=today') && app.includes('const now=new Date(),eventTime=now.toLocaleTimeString') && !app.includes('id="saProxyTime"')],
  ["Proxy approval is restricted to the same date as submission", app.includes("Proxy requests can only be approved on the same date they were submitted.")],
  ["Teachers and linked staff can request proxy attendance for another employee", app.includes("const canProxy=!!selfStaff") && app.includes("const proxyStaff=isDirector?activeStaff:activeStaff.filter(p=>!leadershipRecord(p)&&!sameUid(p)&&!sameId(p))")],
  ["Proxy approval prevents duplicate check-in/out and requires approved check-in before check-out", app.includes('if(r.action==="in"&&hasStaffCheckIn(existing))') && app.includes('if(r.action==="out"&&!existing.checkInAt)') && app.includes('if(r.action==="out"&&(!existing.checkInTime||r.eventTime<=existing.checkInTime||new Date(r.eventAt).getTime()<=new Date(existing.checkInAt).getTime()))') && app.includes('if(r.action==="out"&&(existing.checkOutAt||existing.checkOutTime))')],
  ["Self check-out is disabled until check-in exists and respects Edit permission", app.includes("const syncSelfCheckout=async()=>") && app.includes('out.disabled=!checkedIn||checkedOut||!can("staffAttendance","add")') && app.includes('el("saDate").addEventListener("change",syncSelfCheckout)')],
  ["Self check-out uses the same Director-granted Add permission as the Firestore self-attendance update", app.includes('out.disabled=!checkedIn||checkedOut||!can("staffAttendance","add")') && app.includes('if(!can("staffAttendance","add"))throw Error(kind==="in"?"No permission to check in.":"No permission to check out.")')],
  ["Validation Centre includes an isolated dummy check-in and check-out simulation", app.includes("Staff attendance check-in then check-out completes with a dummy record") && app.includes("SIM-ATT-001") && app.includes("SIM-UID")],
  ["Self check-in creates without a missing-document read and check-out requires a saved check-in and later time", !app.includes('await runTransaction(db,async tx=>{const snap=await tx.get(ref)') && app.includes('if(!old?.checkInAt)throw Error("Check-in must be recorded before check-out.")') && app.includes('Check-out must be later than check-in.')],
  ["Proxy check-out request and Director approval require later time than approved check-in", app.includes('Proxy check-out time must be later than the approved check-in time.') && app.includes('Proxy check-out must be later than the approved check-in.')],
  ["Firestore self check-out is UID-bound, preserves check-in, requires later time and limits changed fields", rules.includes("resource.data.get('staffUid', '') == request.auth.uid") && rules.includes("request.resource.data.get('checkOutAt', '') > resource.data.get('checkInAt', '')") && rules.includes("request.resource.data.get('checkOutTime', '') > resource.data.get('checkInTime', '')") && rules.includes("affectedKeys().hasOnly(['checkOutAt','checkOutTime','checkOutPhoto','status','updatedAt','updatedBy'])")],
  ["Teacher attendance lookup includes UID-linked records even when login and HR staff IDs differ", app.includes('where("staffUid","==",user.uid)') && app.includes('linkedAttendanceId=String(uidAttendance[0]?.staffId||"")')],
  ["Self-attendance buttons reflect saved state and separate Add/Edit permissions", app.includes('inn.disabled=checkedIn||!can("staffAttendance","add")') && app.includes('out.disabled=!checkedIn||checkedOut||!can("staffAttendance","add")') && app.includes('out.textContent=checkedOut?"✓ Checked out":checkedIn?"📷 Check out"')],
  ["Staff Attendance screen-specific permission takes precedence over legacy collection permission", app.includes('function can(module,action="view"){if(isDirector())return true;const activeModule=moduleRef(current);if(activeModule&&collectionMap[current]===module){const screenPermission=permissions?.[modulePermissionId(activeModule[0],activeModule[3])]?.[action];if(typeof screenPermission==="boolean")return screenPermission}')],
  ["Firestore staff attendance permission resolves screen, collection and legacy attendance keys", rules.includes("screen_staff_attendance_staffAttendance") && rules.includes("modules.get('staffAttendance'") && rules.includes("modules.get('attendance'")],
  ["Student and parent fee reads use bounded short-circuit rules", rules.includes("module in ['charges','payments'] ?") && rules.includes("schoolPermission('fees', 'view') && studentOwnsRecord()") && rules.includes("parentCanReadLinkedRecord(module)")],
  ["Proxy request creation is scoped to the authenticated staff member and attendance permissions", rules.includes("module == 'proxyAttendanceRequests' ? (signedIn() && hasProfile()") && rules.includes("canWriteStaffAttendance(request.resource.data.staffId, 'add')")],
  ["Only Director can decide proxy requests; requests cannot be deleted", rules.includes("schoolDirector() && resource.data.status == 'Pending'") && rules.includes("module == 'proxyAttendanceRequests' ? false")],
  ["Director-managed class and section management is available", app.includes("Class & Section Management") && app.includes("async function renderClassManagement")],
  ["Class manager seeds Play House through Class 10 as configurable records", app.includes('const defaults=["Play House","Nursery","LKG","UKG",...Array.from({length:10},(_,i)=>String(i+1))]') && app.includes('sections:["A","B","C","D"]')],
  ["Class and section selections use the central class register", app.includes("async function getActiveClassSettings()") && app.includes('data-k="className"') && app.includes('data-k="section"') && app.includes("const configuredClasses=await getActiveClassSettings(),classOptions=configuredClasses.map(x=>x.name)")],
  ["Student attendance and academic work read centrally configured classes", app.includes("const configuredClasses=await getActiveClassSettings();const cls=s=>configuredClassName") && app.includes("const configuredClasses=await getActiveClassSettings();const classes=configuredClasses.length?configuredClasses.map(x=>x.name):[]")],
  ["Only Director can add, update or delete central class records", rules.includes("module == 'classSettings' ? schoolDirector()") && rules.includes("module == 'classSettings' ? (schoolDirector() || hasProfile())")],
  ["Firestore permits authenticated Principal and Vice Principal self attendance", rules.includes("ownStaffAccount(staffId, staffData) && staffAttendancePermission(actionName)") && rules.includes("function staffAttendancePermission(actionName)") && rules.includes("roleModules.get('attendance', {}).get(actionName, null)") && rules.includes("roleModules.get(screenKey, {}).get(actionName, null)")],
  ["Firestore blocks attendance on active leave dates", rules.includes("function staffLeaveLocked") && rules.includes("!staffLeaveLocked")],
  ["Director override requires absent status and reason", rules.includes("function directorAbsentOverride") && rules.includes("overrideReason is string")],
  ["Class registry uses an initialization marker and does not reseed after the Director removes all classes", app.includes('recordType==="classRegistryMeta"') && app.includes('id:"__registry_meta__"') && app.includes("hasRegistryMarker")],
  ["Class and section selectors cover admissions, office allocation, sibling details and inventory applicability", app.includes('["officeClassAllotted","officeSectionAllotted"]') && app.includes('["siblingClass","siblingSection"]') && app.includes('["applicableClass",null]')],
  ["Class-specific section selectors are populated from the central register across exams, reports, promotion, timetable, ID cards and exam duties", app.includes("syncExamSections") && app.includes("syncReportSections") && app.includes("syncPromotionSections") && app.includes("configuredSectionsFor") && app.includes("syncIdSections") && app.includes("syncDutySections")],
  ["Director can configure non-class dropdown options centrally for new and edited records", app.includes("async function renderDynamicConfiguration()") && app.includes('getRows("erpConfigurations",2000)') && app.includes("dynamicConfig")],
  ["Class configuration supports an intentionally empty registry without showing stale built-in choices", app.includes("if(!hasRegistryMarker&&!classRows.length)") && app.includes('if(configuredClasses.length){')===false && app.includes('const classPairs=[["className","section"]')],

  ["Class registry is used in admission enquiries, reports and transport payment forms", app.includes("configuredClasses.map(x=>x.name):[") && app.includes("classRegistry.map(c=>c.name)") && app.includes('configuredClasses.map(x=>\'<option value=\"\'+escapeHtml(x.name)')],
  ["Legacy Class 5 and configured 5 labels resolve to the same central class record", app.includes("function configuredClassName(value,classRows=[])") && app.includes("configuredSectionsFor(className,classRows=[])")],
  ["Director-managed ERP dropdown configuration is available", app.includes("async function renderDynamicConfiguration") && app.includes("ERP Configuration") && app.includes("erpConfigurations")],
  ["Configured dropdown options apply to both new and edited forms", app.includes('x.moduleName===current&&x.fieldKey===select.name') && app.includes('x.moduleName===current&&x.fieldKey===f.key')],
  ["Only Director can create, update and delete dynamic ERP configuration", rules.includes("'erpConfigurations'") && (rules.match(/module == 'erpConfigurations' \? schoolDirector\(\)/g)||[]).length >= 3],
  ["Dynamic timetable planner exposes settings, subject targets, teacher eligibility, class and teacher views, and workload checks", app.includes('async function renderTimetableManager()') && app.includes('"Settings","Subjects","Teacher Assignments","Class Timetable","Teacher Timetable","Workload & Checks"') && app.includes('cfg("plannerSettings")') && app.includes('cfg("plannerSubjects")') && app.includes('cfg("teacherAssignments")') && app.includes("const validate=rows=>") && app.includes("const renderWorkload=")],
  ["ERP Configuration navigation remains Director-only", app.includes('m[0]==="ERP Configuration"?isDirector():')],
  ["Workflow-critical dropdowns are protected from unsafe custom values", app.includes("const DYNAMIC_OPTION_FIELDS=") && app.includes("function isDynamicOptionFieldAllowed(moduleName,fieldKey)") && app.includes("Workflow-critical statuses, finance codes and attendance codes remain protected.")],

];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  console.log("PASS", name);
}
console.log(`ERP browser/security smoke checks passed: ${checks.length}`);

assert.ok(app.includes('label:"Fees & Billing"') && app.includes('"Billing Dashboard","Fee Configuration","Fee Discounts","Bill Generation","Final Recurring Fee Summary","Opening Back Dues","Print & Drafts","Student Ledger","Fee Receipts","Fees & Payments"') && app.includes('"Fee Collection"') && app.includes('"Fee Setup"'), "all existing fee functions are grouped under Fees & Billing with their current workspaces retained");
assert.ok(app.includes('label:"Inventory & Store"') && app.includes('"Inventory","Suppliers","Vendor Bills","Cash Sales","Sales Returns"'), "inventory, suppliers, vendor bills and counter sales remain under Inventory & Store");
assert.ok(app.includes("async function renderBillingDashboard()") && app.includes('id="billingStudentSearch"') && app.includes('id="billingFindStudent"') && app.includes('id="billingBulkPosting"'), "Billing Home provides student lookup and direct core actions");
assert.ok(app.includes('let billingLedgerAdmissionNo=null;') && app.includes('if(current==="Student Ledger"){const admissionNo=billingLedgerAdmissionNo;billingLedgerAdmissionNo=null;await showStudentFeeLedger(admissionNo);return}'), "student lookup opens the existing ledger with the selected admission number");
