import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp, collection, getDocs } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { createSchoolDataStore } from "./firestore-data.js?v=20261215-student-full-access-2";

function formatDateDisplay(value){
 if(value===undefined||value===null||value==="")return "—";
 if(typeof value==="string"){const s=value.trim(),iso=s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/),dmy=s.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);if(iso)return iso[3]+iso[2]+iso[1];if(dmy)return dmy[1]+dmy[2]+dmy[3]}
 const d=value?.toDate?value.toDate():(value instanceof Date?value:(typeof value==="number"?new Date(value):null));
 if(!d||Number.isNaN(d.getTime()))return String(value);
 return String(d.getDate()).padStart(2,"0")+String(d.getMonth()+1).padStart(2,"0")+d.getFullYear();
}
function formatTimeDisplay(value){
 if(value===undefined||value===null||value==="")return "—";
 if(typeof value==="string"){const s=value.trim();if(/^\d{6}$/.test(s))return s;if(/^\d{4}$/.test(s))return s+"00";const m=s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);if(m){let h=Number(m[1]);if(m[4])h=(h%12)+(m[4].toUpperCase()==="PM"?12:0);return String(h).padStart(2,"0")+m[2]+(m[3]||"00")}}
 const d=value?.toDate?value.toDate():(value instanceof Date?value:(typeof value==="number"?new Date(value):null));
 if(!d||Number.isNaN(d.getTime()))return String(value);
 return String(d.getHours()).padStart(2,"0")+String(d.getMinutes()).padStart(2,"0")+String(d.getSeconds()).padStart(2,"0");
}
function formatDateTimeDisplay(value){const d=value?.toDate?value.toDate():(value instanceof Date?value:(typeof value==="number"||typeof value==="string"?new Date(value):null));return !d||Number.isNaN(d.getTime())?formatDateDisplay(value):formatDateDisplay(d)+" "+formatTimeDisplay(d)}
const root = document.getElementById("mj-auth-root");
const appRoot = document.getElementById("mj-school-app");
const DIRECTOR_UID = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const COLLECTIONS = [
  "students", "fees", "charges", "payments", "ledgerPayments", "discounts",
  "attendance", "teachers", "teacherProfiles", "teacherAttendance", "teacherLeaves",
  "leaveRequests", "otherStaff", "schoolHolidays", "studentClosures", "exams",
  "homework", "assessments", "miscBills", "uniformPrices", "bookPrices",
  "otherChargeDefs", "payrollRecords", "otherStaffAttendance",
  "teacherAttendanceRequests", "adminAttendance", "schoolSettings"
];
const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const withTimeout = (promise, label, ms = 25000) => Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(label + " timed out. Check your internet connection and Firebase status.")), ms))]);
let pendingAuthError = "";

if (appRoot) appRoot.hidden = true;
if (!root || !appRoot) {
  console.error("Missing school app integration anchors.");
} else if (!firebaseConfig.apiKey || firebaseConfig.apiKey.includes("PASTE_")) {
  root.innerHTML = '<section class="mj-auth-card"><h2>M.J. International School</h2><p>Firebase setup is incomplete. Check firebase-config.js.</p></section>';
} else {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);

  function renderLogin(message = "") {
    root.hidden = false;
    root.innerHTML = `
      <section class="mj-auth-card">
        <h2>M.J. International School</h2>
        <p>School Management System · Secure school sign in</p>
        <form id="mj-login-form">
          <label for="mj-email">Email / Login ID</label>
          <input id="mj-email" type="text" autocomplete="username" required>
          <label for="mj-password">Password</label>
          <input id="mj-password" type="password" autocomplete="current-password" required>
          <button class="action" type="submit">Sign in</button>
          <button class="secondary" type="button" id="mj-forgot-password">Forgot password?</button>
          <p id="mj-auth-message" role="status">${esc(message)}</p>
        </form>
      </section>`;
    document.getElementById("mj-login-form").addEventListener("submit", async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const loginField = form.querySelector("#mj-email");
      const passwordField = form.elements.namedItem("mj-password");
      const status = form.querySelector("#mj-auth-message");
      if (!loginField || !passwordField || !status) {
        renderLogin("Login form was refreshed unexpectedly. Please enter your details again.");
        return;
      }
      const login = loginField.value.trim();
      const password = passwordField.value;
      const email = login.includes("@") ? login : login.toLowerCase() + "@students.mj-school.local";
      status.textContent = "Signing in…";
      try {
        await withTimeout(signInWithEmailAndPassword(auth, email, password), "Sign-in", 30000);
        const currentStatus = document.getElementById("mj-auth-message");
        if (currentStatus) currentStatus.textContent = "Account verified. Loading school records…";
      } catch (error) {
        const currentStatus = document.getElementById("mj-auth-message");
        if (currentStatus) currentStatus.textContent = error.code === "auth/invalid-credential"
          ? "Login ID or password is incorrect."
          : "Sign-in failed: " + (error?.message || String(error));
        console.error("School sign-in error:", error);
      }
    });
    document.getElementById("mj-forgot-password").addEventListener("click", async () => {
      const login = document.getElementById("mj-email").value.trim();
      const status = document.getElementById("mj-auth-message");
      if (!login.includes("@")) { status.textContent = "Enter the registered email address to reset the password."; return; }
      try { await sendPasswordResetEmail(auth, login); status.textContent = "Reset email sent. Check your inbox and spam folder."; }
      catch (error) { status.textContent = "Could not send reset email: " + error.message; }
    });
  }


  const ROLE_LABELS = { director:"Director", principal:"Principal", vice_principal:"Vice Principal", teacher:"Teacher", student:"Student" };
  const ROLE_COLLECTIONS = {
    principal:["students","attendance","exams","homework","assessments","charges","payments","fees","discounts","ledgerPayments","miscBills","uniformPrices","bookPrices","otherChargeDefs","studentClosures","otherStaffAttendance","teacherAttendance","adminAttendance","leaveRequests"],
    vice_principal:["students","attendance","exams","homework","assessments","charges","payments","studentClosures","otherStaffAttendance","teacherAttendance","adminAttendance","leaveRequests"],
    teacher:["attendance","exams","homework","assessments","studentClosures","schoolHolidays","adminAttendance","leaveRequests"],
    student:["attendance","exams","homework","assessments","charges","payments","studentClosures"]
  };
  const loginEmail = value => String(value || "").trim().toLowerCase().replace(/\\s+/g,"") + "@students.mj-school.local";

  function showRolePortal(user, profile, store) {
    root.hidden = false;
    appRoot.hidden = true;
    const role = profile.role;
    const names = ROLE_COLLECTIONS[role] || [];
    root.innerHTML = `
      <section class="mj-auth-card" style="max-width:760px;max-height:90vh;overflow:auto">
        <h2>M.J. International School</h2>
        <p><b>${esc(profile.displayName || ROLE_LABELS[role] || "School User")}</b> · ${esc(ROLE_LABELS[role] || role)}</p>
        <p class="muted">Signed in securely. Your access is limited by your assigned role.</p>
        <div class="grid" id="mj-role-modules">${names.map(n=>`<button class="secondary" type="button" data-module="${esc(n)}">${esc(({students:"Student Records",fees:"Complete Fee Management",discounts:"Fee Discounts",ledgerPayments:"Ledger Payments",miscBills:"Miscellaneous Bills",uniformPrices:"Uniform Price List",bookPrices:"Book Price List",otherChargeDefs:"Other Charge Definitions",attendance:"Attendance",exams:"Examinations",homework:"Assignments",assessments:"Assessments",charges:"Fee Charges",payments:"Fee Payments",studentClosures:"Student Holiday & Closure Notices",schoolHolidays:"Teacher Holiday Calendar",otherStaffAttendance:"Non-teaching Staff Attendance",teacherAttendance:"Teacher Attendance (On Behalf)",adminAttendance:"My Daily Attendance",leaveRequests:"Apply for Leave"})[n] || n)}</button>`).join("")}</div>
        <div id="mj-role-data" class="panel" style="margin-top:14px"><p>Select a module to view permitted records.</p></div>
        <button class="secondary" id="mj-role-logout" type="button">Sign out</button>
      </section>`;
    if (role !== "director" && typeof store.getRolePermissions === "function") { store.getRolePermissions(role).then(modules => { if (Array.isArray(modules)) root.querySelectorAll("[data-module]").forEach(button => { const required = ["principal","vice_principal"].includes(role) && names.includes(button.dataset.module); button.hidden = !required && !modules.includes(button.dataset.module); }); }).catch(error => console.warn("Role permissions could not be loaded:", error)); }
    root.querySelectorAll("[data-module]").forEach(button => button.addEventListener("click", async () => {
      const target = root.querySelector("#mj-role-data");
      const name = button.dataset.module;
      target.textContent = "Loading " + name + "…";
      try {

        if(name==="fees"&&role==="principal"){
          const registers=["fees","charges","payments","ledgerPayments","discounts","miscBills","uniformPrices","bookPrices","otherChargeDefs"];let selected="fees",rows=[];
          const load=async()=>{target.textContent="Loading fee records…";try{rows=await store.listPrincipalFeeRecords(selected);draw();}catch(e){target.textContent="Fee records could not load: "+e.message;}};
          const draw=()=>{const body=rows.map(x=>{const data={...x};delete data.id;return "<tr><td>"+esc(x.id)+"</td><td>"+esc(JSON.stringify(data).slice(0,240))+"</td><td><button class='secondary' data-pfee-edit='"+esc(x.id)+"'>Edit</button> <button class='danger' data-pfee-delete='"+esc(x.id)+"'>Delete</button></td></tr>";}).join("");target.innerHTML='<h3>Complete Fee Management</h3><p>Principal can view, add, edit and delete records in every fee register.</p><label>Fee register</label><select id="pfee-register">'+registers.map(x=>'<option '+(x===selected?'selected':'')+' value="'+x+'">'+x+'</option>').join('')+'</select><button class="secondary" id="pfee-refresh">Refresh</button> <button class="secondary" id="pfee-new">New record</button><div class="tablewrap"><table><thead><tr><th>ID</th><th>Record</th><th>Actions</th></tr></thead><tbody>'+body+'</tbody></table></div><section class="panel"><h4>Add / Edit fee record</h4><label>Record ID</label><input id="pfee-id"><label>Record data (JSON)</label><textarea id="pfee-json" rows="7" style="width:100%;font-family:monospace"></textarea><button class="action" id="pfee-save">Save record</button><p id="pfee-status" role="status"></p></section>';};
            target.querySelector("#pfee-register").onchange=async e=>{selected=e.target.value;await load();};target.querySelector("#pfee-refresh").onclick=load;target.querySelector("#pfee-new").onclick=()=>{target.querySelector("#pfee-id").value="";target.querySelector("#pfee-json").value="{}";};
            target.querySelectorAll("[data-pfee-edit]").forEach(b=>b.onclick=()=>{const x=rows.find(v=>v.id===b.dataset.pfeeEdit);if(!x)return;target.querySelector("#pfee-id").value=x.id;const y={...x};delete y.id;target.querySelector("#pfee-json").value=JSON.stringify(y,null,2);});
            target.querySelectorAll("[data-pfee-delete]").forEach(b=>b.onclick=async()=>{if(!confirm("Delete this fee record?")||!confirm("Confirm again: permanently delete this fee record?"))return;try{await store.removePrincipalFeeRecord(selected,b.dataset.pfeeDelete);await load();}catch(e){target.querySelector("#pfee-status").textContent="Delete failed: "+e.message;}});
            target.querySelector("#pfee-save").onclick=async()=>{const id=target.querySelector("#pfee-id").value.trim(),status=target.querySelector("#pfee-status");if(!id){status.textContent="Enter a record ID.";return;}let value;try{value=JSON.parse(target.querySelector("#pfee-json").value);if(!value||typeof value!=="object"||Array.isArray(value))throw Error();}catch{status.textContent="Enter valid JSON.";return;}try{await store.putPrincipalFeeRecord(selected,id,value);status.textContent="Saved.";await load();}catch(e){status.textContent="Save failed: "+e.message;}};
          await load();return;
        }
        if(name==="leaveRequests"&&["principal","vice_principal","teacher"].includes(role)){
          const load=async()=>{const rows=await store.listMyLeaveRequests();draw(rows);};
          const draw=rows=>{
            target.innerHTML="<h3>Staff Leave Application</h3><p>Submit a leave request from your own staff login. Requests remain Pending until reviewed by the Director.</p><form id='staff-leave-form'><div class='grid'><div><label>Leave type</label><select id='leave-type' required><option>Casual Leave</option><option>Sick Leave</option><option>Emergency Leave</option><option>Other</option></select></div><div><label>From date</label><input id='leave-from' type='date' required></div><div><label>To date</label><input id='leave-to' type='date' required></div></div><label>Reason</label><textarea id='leave-reason' rows='4' required minlength='5' maxlength='1000' placeholder='Explain the reason for your leave'></textarea><button class='action' type='submit'>Submit Leave Application</button><p id='leave-status' role='status'></p></form><h4>My Leave Applications</h4><div class='tablewrap'><table><thead><tr><th>Type</th><th>From</th><th>To</th><th>Days</th><th>Reason</th><th>Status</th></tr></thead><tbody>"+rows.sort((x,y)=>String(y.createdAt||"").localeCompare(String(x.createdAt||""))).map(x=>"<tr><td>"+esc(x.leaveType||"")+"</td><td>"+esc(formatDateDisplay(x.fromDate||""))+"</td><td>"+esc(formatDateDisplay(x.toDate||""))+"</td><td>"+esc(x.days||"")+"</td><td>"+esc(x.reason||"")+"</td><td>"+esc(x.status||"Pending")+"</td></tr>").join("")+"</tbody></table></div>";
            target.querySelector("#staff-leave-form").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,status=target.querySelector("#leave-status"),fromDate=target.querySelector("#leave-from").value,toDate=target.querySelector("#leave-to").value,reason=target.querySelector("#leave-reason").value.trim();if(!fromDate||!toDate||toDate<fromDate){status.textContent="Please select a valid leave date range.";return;}const submit=e.submitter;submit.disabled=true;try{await store.submitStaffLeaveRequest({leaveType:target.querySelector("#leave-type").value,fromDate,toDate,reason});status.textContent="Leave application submitted. Status: Pending.";form.reset();await load();}catch(err){status.textContent="Could not submit leave application: "+err.message;}finally{submit.disabled=false;}};
          };
          try{await load();}catch(err){target.textContent="Leave applications could not load: "+err.message;}return;
        }
        if(name==="homework"&&["principal","vice_principal","teacher"].includes(role)){
          const [students,records]=await Promise.all([store.listScoped("students"),store.listScoped("homework")]);
          const classes=[...new Set(students.map(s=>String(s.cls||s.className||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
          const subjects=["Hindi","English","Mathematics","Science","Social Studies","General Knowledge","Computer","Drawing","Art & Craft","Moral Science","Environmental Studies","Sanskrit","Physical Education"];
          if(!classes.length){target.innerHTML="<h3>Submit Assignment</h3><p>No student classes found.</p>";return;}
          target.innerHTML="<h3>Submit Assignment</h3><p>Select any class and any subject. Your staff login is recorded with the assignment.</p><form id='staff-hw-form'><label>Class</label><select id='staff-hw-class'>"+classes.map(x=>"<option>"+esc(x)+"</option>").join("")+"</select><label>Subject</label><input id='staff-hw-subject' required maxlength='100' placeholder='Enter any subject'><label>Assignment title</label><input id='staff-hw-title' required maxlength='180'><label>Instructions</label><textarea id='staff-hw-details' required rows='4'></textarea><div class='grid'><div><label>Assigned date</label><input id='staff-hw-date' type='date' required value='"+new Date().toLocaleDateString("en-CA")+"'></div><div><label>Due date</label><input id='staff-hw-due' type='date'></div></div><button class='action' type='submit'>Submit Assignment</button><p id='staff-hw-status' role='status'></p></form><h3>My submitted assignments</h3><div class='tablewrap'><table><thead><tr><th>Class</th><th>Subject</th><th>Title</th><th>Assigned</th><th>Due</th></tr></thead><tbody>"+records.filter(x=>x.submittedBy===user.uid).map(x=>"<tr><td>"+esc(x.cls||x.className||"")+"</td><td>"+esc(x.subject||"")+"</td><td>"+esc(x.title||"")+"</td><td>"+esc(formatDateDisplay(x.assignedDate||""))+"</td><td>"+esc(x.dueDate?formatDateDisplay(x.dueDate):"—")+"</td></tr>").join("")+"</tbody></table></div>";
          target.querySelector("#staff-hw-form").onsubmit=async e=>{e.preventDefault();const status=target.querySelector("#staff-hw-status"),assignedDate=target.querySelector("#staff-hw-date").value,dueDate=target.querySelector("#staff-hw-due").value;if(dueDate&&dueDate<assignedDate){status.textContent="Due date cannot be before assigned date.";return;}const submit=e.submitter;submit.disabled=true;try{await store.putStaffAssignment({cls:target.querySelector("#staff-hw-class").value,subject:target.querySelector("#staff-hw-subject").value,title:target.querySelector("#staff-hw-title").value.trim(),details:target.querySelector("#staff-hw-details").value.trim(),assignedDate,dueDate});status.textContent="Assignment submitted successfully.";submit.disabled=false;}catch(err){status.textContent="Could not submit: "+err.message;submit.disabled=false;}};
          return;
        }
        if(name==="attendance"&&["principal","vice_principal","teacher"].includes(role)){
          const [students,loaded]=await Promise.all([withTimeout(store.listScoped("students"),"Loading students"),withTimeout(store.listScoped("attendance"),"Loading attendance")]);
          const classes=[...new Set(students.map(s=>String(s.cls||s.className||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
          if(!classes.length){target.innerHTML="<h3>Class Attendance</h3><p>No student records were found. Contact the Director.</p>";return;}
          let records=loaded;const today=new Date().toLocaleDateString("en-CA");
          const draw=(className,date)=>{
            const pupils=students.filter(s=>String(s.cls||s.className||"").trim()===className).sort((a,b)=>String(a.adm||a.admissionNo||"").localeCompare(String(b.adm||b.admissionNo||"")));
            const byAdm=new Map(records.filter(r=>r.date===date&&(r.cls||r.className)===className).map(r=>[String(r.adm||r.admissionNo),r]));
            target.innerHTML="<h3>Class-wise Student Attendance</h3><p>Principal, Vice Principal and Teachers can mark every class from Nursery to Class 10.</p><div class='grid'><div><label>Class</label><select id='role-att-class'>"+classes.map(c=>"<option value='"+esc(c)+"' "+(c===className?"selected":"")+">"+esc(c)+"</option>").join("")+"</select></div><div><label>Date</label><input id='role-att-date' type='date' value='"+esc(date)+"'></div></div><div class='tabs'><button type='button' class='secondary' data-all='Present'>Mark All Present</button><button type='button' class='secondary' data-all='Absent'>Mark All Absent</button><button type='button' class='secondary' data-all='Late'>Mark All Late</button><button type='button' class='action' id='role-att-save'>Save Attendance</button></div><div id='role-att-msg' role='status'></div><div class='tablewrap'><table><thead><tr><th>Admission No.</th><th>Student</th><th>Class / Section</th><th>Status</th></tr></thead><tbody>"+pupils.map(s=>{const adm=String(s.adm||s.admissionNo||s.id),r=byAdm.get(adm)||{};return "<tr data-adm='"+esc(adm)+"'><td>"+esc(adm)+"</td><td>"+esc(s.name||s.studentName||"")+"</td><td>"+esc(className+" "+(s.section||""))+"</td><td><select class='role-att-status'><option "+((r.status||"Present")==="Present"?"selected":"")+">Present</option><option "+(r.status==="Absent"?"selected":"")+">Absent</option><option "+(r.status==="Late"?"selected":"")+">Late</option></select></td></tr>";}).join("")+"</tbody></table></div>";
            target.querySelector("#role-att-class").onchange=e=>draw(e.target.value,target.querySelector("#role-att-date").value);
            target.querySelector("#role-att-date").onchange=e=>draw(className,e.target.value);
            target.querySelectorAll("[data-all]").forEach(b=>b.onclick=()=>target.querySelectorAll(".role-att-status").forEach(sel=>sel.value=b.dataset.all));
            target.querySelector("#role-att-save").onclick=async()=>{const msg=target.querySelector("#role-att-msg"),dateValue=target.querySelector("#role-att-date").value;if(!dateValue){msg.textContent="Select an attendance date.";return;}const btn=target.querySelector("#role-att-save");btn.disabled=true;msg.textContent="Saving class attendance…";try{const updates=[...target.querySelectorAll("tbody tr[data-adm]")].map(tr=>{const adm=tr.dataset.adm,s=pupils.find(x=>String(x.adm||x.admissionNo||x.id)===adm);return store.putClassStudentAttendance({adm,name:s?.name||s?.studentName||"",cls:className,section:s?.section||"",date:dateValue,status:tr.querySelector("select").value});});await Promise.all(updates);records=await store.listScoped("attendance");msg.textContent="Attendance saved for "+updates.length+" students.";draw(className,dateValue);}catch(err){msg.textContent="Could not save attendance: "+err.message;btn.disabled=false;}};
          };draw(classes[0],today);return;
        }
        if(role==="teacher"&&name==="schoolHolidays"){
          const holidays=await withTimeout(store.listScoped("schoolHolidays"),"Loading teacher holidays");
          const now=new Date(),monthInput=now.toLocaleDateString("en-CA").slice(0,7);
          const draw=month=>{
            if(!/^\d{4}-\d{2}$/.test(month))return;
            const [yy,mm]=month.split("-").map(Number),first=new Date(yy,mm-1,1),days=new Date(yy,mm,0).getDate(),offset=(first.getDay()+6)%7;
            const byDate=new Map(holidays.map(h=>[h.date,h]));
            let cells="";
            for(let i=0;i<offset;i++)cells+="<div class='calendar-day muted'></div>";
            for(let day=1;day<=days;day++){const date=month+"-"+String(day).padStart(2,"0"),h=byDate.get(date),sunday=new Date(yy,mm-1,day).getDay()===0;cells+="<div class='calendar-day' style='min-height:76px;padding:6px;border:1px solid #dbe2ea;border-radius:7px;background:"+(h?"#fff0d9":sunday?"#f1f4f8":"#fff")+"'><b>"+day+"</b>"+(h?"<div style='font-size:12px;color:#9a5300'>"+esc(h.name)+"</div>":sunday?"<div style='font-size:11px;color:#667085'>Sunday</div>":"")+"</div>";}
            target.innerHTML="<h3>Teacher Holiday Calendar</h3><p>Official school holidays and Sundays are shown here. The Director maintains the official holiday list.</p><label>Select month</label><input id='teacher-holiday-month' type='month' value='"+month+"'><div class='grid' style='grid-template-columns:repeat(7,minmax(0,1fr));gap:5px;margin-top:12px'>"+["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(x=>"<b style='text-align:center'>"+x+"</b>").join("")+cells+"</div><h4>Holiday list</h4><div class='tablewrap'><table><thead><tr><th>Date</th><th>Holiday</th><th>Type</th></tr></thead><tbody>"+holidays.filter(h=>h.date&&h.date.startsWith(month)).sort((x,y)=>x.date.localeCompare(y.date)).map(h=>"<tr><td>"+esc(formatDateDisplay(h.date))+"</td><td>"+esc(h.name)+"</td><td>"+esc(h.type||"Other")+"</td></tr>").join("")+"</tbody></table></div>";
            target.querySelector("#teacher-holiday-month").addEventListener("change",e=>draw(e.target.value));
          };draw(monthInput);return;
        }
        if (["principal","vice_principal"].includes(role) && name === "otherStaffAttendance") {
          const [staff, attendance] = await Promise.all([
            withTimeout(store.listScoped("otherStaff"), "Loading non-teaching staff"),
            withTimeout(store.listScoped("otherStaffAttendance"), "Loading staff attendance")
          ]);
          const today = new Date().toLocaleDateString("en-CA");
          const renderRows = date => {
            const active = staff.filter(x => (x.status || "Active") === "Active");
            const records = new Map(attendance.filter(x => x.date === date).map(x => [x.staffId, x]));
            target.innerHTML = "<h3>Non-teaching Staff Attendance</h3><p>Principal or Vice Principal can mark attendance only for active non-teaching staff. Director, Principal, Vice Principal and teachers are excluded.</p><label>Attendance date</label><input id='principal-staff-date' type='date' value='"+esc(date)+"'><div class='tablewrap'><table><thead><tr><th>Employee</th><th>Category</th><th>Status</th></tr></thead><tbody>"+active.map(x => {
              const old = records.get(x.id);
              const status = old?.status || "Present";
              return "<tr><td>"+esc(x.name)+"</td><td>"+esc(x.category)+"</td><td><select data-staff-attendance='"+esc(x.id)+"'>"+["Present","Absent","Late","Leave"].map(v=>"<option "+(v===status?"selected":"")+">"+v+"</option>").join("")+"</select></td></tr>";
            }).join("")+"</tbody></table></div><button class='action' id='save-principal-staff-attendance' type='button'>Save Attendance</button><p id='principal-staff-attendance-status' role='status'></p>";
            target.querySelector("#principal-staff-date").addEventListener("change", e => renderRows(e.target.value));
            target.querySelector("#save-principal-staff-attendance").addEventListener("click", async () => {
              const date = target.querySelector("#principal-staff-date").value;
              const status = target.querySelector("#principal-staff-attendance-status");
              if (!date) { status.textContent = "Select an attendance date."; return; }
              status.textContent = "Saving attendance…";
              try {
                const selects = [...target.querySelectorAll("[data-staff-attendance]")];
                for (const select of selects) {
                  const person = active.find(x => x.id === select.dataset.staffAttendance);
                  if (!person) continue;
                  await store.putPrincipalStaffAttendance(person.id, {
                    staffId: person.id, employeeName: person.name, category: person.category,
                    employeeRole: "other_staff", date, status: select.value
                  });
                }
                status.textContent = "Attendance saved for "+selects.length+" non-teaching staff member(s).";
              } catch (error) { status.textContent = "Could not save attendance: "+error.message; }
            });
          };
          renderRows(today);
          return;
        }
        if(name==="adminAttendance"&&["principal","vice_principal","teacher"].includes(role)){
          const rows=await withTimeout(store.listScoped("adminAttendance"),"Loading your attendance");
          const today=new Date().toLocaleDateString("en-CA");
          const render=date=>{
            const old=rows.find(x=>x.employeeUid===user.uid&&x.date===date)||{};
            target.innerHTML="<h3>My Daily Attendance</h3><p>Take a live photo for each punch. Time is recorded automatically.</p><label>Date</label><input id='my-date' type='date' value='"+esc(date)+"'><p><b>Check-in:</b> "+esc(old.inTime?formatTimeDisplay(old.inTime):"Not marked")+"</p>"+(old.inPhoto?"<img alt='Check-in photo' style='max-width:130px;border-radius:8px' src='"+old.inPhoto+"'>":"")+"<label>Check-in photo</label><input id='my-in-photo' type='file' accept='image/*' capture='user'><button class='action' id='save-in' type='button' "+(old.inTime?"disabled":"")+">Mark Check-in</button><hr><p><b>Check-out:</b> "+esc(old.outTime?formatTimeDisplay(old.outTime):"Not marked")+"</p>"+(old.outPhoto?"<img alt='Check-out photo' style='max-width:130px;border-radius:8px' src='"+old.outPhoto+"'>":"")+"<label>Check-out photo</label><input id='my-out-photo' type='file' accept='image/*' capture='user'><button class='action' id='save-out' type='button' "+(!old.inTime||old.outTime?"disabled":"")+">Mark Check-out</button><p id='my-msg' role='status'></p>";
            target.querySelector("#my-date").onchange=e=>render(e.target.value);
            const readPhoto=async input=>{const file=input.files?.[0];if(!file)throw new Error("Please take a photo first.");if(!file.type.startsWith("image/"))throw new Error("Select a valid photo.");const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();const scale=Math.min(1,900/Math.max(img.width,img.height)),canvas=document.createElement("canvas");canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);canvas.getContext("2d").drawImage(img,0,0,canvas.width,canvas.height);return canvas.toDataURL("image/jpeg",0.68);}finally{URL.revokeObjectURL(url);}};
            const savePunch=async kind=>{const msg=target.querySelector("#my-msg"),btn=target.querySelector(kind==="in"?"#save-in":"#save-out");btn.disabled=true;msg.textContent="Saving photo and attendance…";try{const photo=await readPhoto(target.querySelector(kind==="in"?"#my-in-photo":"#my-out-photo"));const now=new Date(),time=formatTimeDisplay(now);await store.putAdminSelfAttendance({date:target.querySelector("#my-date").value,status:"Present",[kind==="in"?"inTime":"outTime"]:time,[kind==="in"?"inPhoto":"outPhoto"]:photo});msg.textContent=(kind==="in"?"Check-in":"Check-out")+" saved at "+time+".";const refreshed=await store.listScoped("adminAttendance");rows.splice(0,rows.length,...refreshed);render(target.querySelector("#my-date").value);}catch(err){msg.textContent="Could not save: "+err.message;btn.disabled=false;}};
            target.querySelector("#save-in").onclick=()=>savePunch("in");target.querySelector("#save-out").onclick=()=>savePunch("out");
          };render(today);return;
        }
        if(name==="teacherAttendance"&&["principal","vice_principal"].includes(role)){
          const [teachers,loaded]=await Promise.all([store.listScoped("teachers"),store.listScoped("teacherAttendance")]);
          let records=loaded;
          const today=new Date().toLocaleDateString("en-CA");
          const render=date=>{
            const rows=records.filter(r=>r.date===date).sort((x,y)=>String(x.teacherId).localeCompare(String(y.teacherId)));
            const byTeacher=new Map(rows.map(r=>[r.teacherId,r]));
            target.innerHTML="<h3>Teacher Attendance on Their Behalf</h3><p>Principal and Vice Principal can mark or correct a teacher’s attendance directly. A reason is compulsory and each entry records who marked it.</p><form id='proxy-form'><div class='grid'><div><label>Teacher</label><select id='proxy-teacher' required>"+teachers.map(t=>"<option value='"+esc(t.id)+"'>"+esc(t.name)+"</option>").join("")+"</select></div><div><label>Date</label><input id='proxy-date' type='date' required value='"+esc(date)+"'></div><div><label>Status</label><select id='proxy-status'>"+["Present","Absent","Late","Leave"].map(v=>"<option>"+v+"</option>").join("")+"</select></div><div><label>In time</label><input id='proxy-in' type='time' step='1'></div><div><label>Out time</label><input id='proxy-out' type='time' step='1'></div></div><label>Reason teacher could not mark own attendance *</label><textarea id='proxy-reason' required minlength='5'></textarea><button class='action'>Save Teacher Attendance</button><p id='proxy-msg' role='status'></p></form><h4>Attendance for selected date</h4><div class='tablewrap'><table><thead><tr><th>Teacher</th><th>Status</th><th>In</th><th>Out</th><th>Reason</th><th>Marked by</th></tr></thead><tbody>"+rows.map(r=>"<tr><td>"+esc((teachers.find(t=>t.id===r.teacherId)||{}).name||r.teacherId)+"</td><td>"+esc(r.status||"—")+"</td><td>"+esc(r.inTime?formatTimeDisplay(r.inTime):"—")+"</td><td>"+esc(r.outTime?formatTimeDisplay(r.outTime):"—")+"</td><td>"+esc(r.entryReason||"")+"</td><td>"+esc(r.enteredByName||r.enteredByRole||"")+"</td></tr>").join("")+"</tbody></table></div>";
            target.querySelector("#proxy-date").addEventListener("change",e=>render(e.target.value));
            const current=byTeacher.get(target.querySelector("#proxy-teacher").value)||{};
            target.querySelector("#proxy-status").value=current.status||"Present";
            target.querySelector("#proxy-in").value=current.inTime||"";
            target.querySelector("#proxy-out").value=current.outTime||"";
            target.querySelector("#proxy-teacher").addEventListener("change",e=>{const r=byTeacher.get(e.target.value)||{};target.querySelector("#proxy-status").value=r.status||"Present";target.querySelector("#proxy-in").value=r.inTime||"";target.querySelector("#proxy-out").value=r.outTime||"";target.querySelector("#proxy-reason").value="";});
            target.querySelector("#proxy-form").onsubmit=async e=>{e.preventDefault();const msg=target.querySelector("#proxy-msg"),teacherId=target.querySelector("#proxy-teacher").value,reason=target.querySelector("#proxy-reason").value.trim();if(reason.length<5){msg.textContent="Enter a reason of at least 5 characters.";return;}try{await store.putTeacherAttendanceRequest({teacherId,date:target.querySelector("#proxy-date").value,status:target.querySelector("#proxy-status").value,inTime:target.querySelector("#proxy-in").value,outTime:target.querySelector("#proxy-out").value,reason});msg.textContent="Attendance saved directly.";records=await store.listScoped("teacherAttendance");render(target.querySelector("#proxy-date").value);}catch(err){msg.textContent="Could not save attendance: "+err.message;}};
          };render(today);return;
        }
        const rows = await withTimeout(store.listScoped(name), "Loading " + name);
        // The legacy school records use adm/name/cls (not admissionNo/studentName/className).
        // Include both schemas so role portals show real records instead of blank tables.
        const fieldsByModule = {
          students:["adm","name","fatherName","motherName","dob","gender","cls","className","section","phone","whatsapp","address","admissionDate","activeStudent"],
          attendance:["date","adm","studentName","name","cls","className","section","status","remarks","markedBy"],
          exams:["date","adm","studentName","name","cls","className","section","exam","subject","writtenMarks","oralMarks","marks","maximum","grade"],
          homework:["assignedDate","dueDate","cls","className","subject","title","details","teacher","status"],
          assessments:["date","adm","studentName","name","cls","className","section","subject","assessment","title","marks","total","grade","remarks"],
          charges:["createdOn","invoiceNo","adm","studentName","month","amount","dueDate","status","category"],
          payments:["date","invoiceNo","adm","studentName","month","amount","mode","status"],
          studentClosures:["date","name","title","details","reason","reopenDate","status"],
          schoolHolidays:["date","name","type","description"],
          otherStaffAttendance:["date","employeeName","staffId","category","status","markedByRole"],
          teacherAttendance:["date","teacherId","status","inTime","outTime","entryReason","enteredByName","enteredByRole"],
          adminAttendance:["date","status","inTime","outTime","employeeRole"]
        };
        const fields = fieldsByModule[name] || ["date","adm","admissionNo","studentName","name","cls","className","section","subject","title","details","status","exam","marks","maximum","total","amount","paid","balance","dueDate","invoiceNo","category","description","reason"];
        const filtered = rows.map(row => Object.fromEntries(fields.filter(k=>row[k]!==undefined && row[k]!==null && typeof row[k]!=="object").map(k=>[k,row[k]])));
        const isStudentAdmin = name === "students" && ["principal","vice_principal"].includes(role);
        if (!filtered.length && !isStudentAdmin) { target.innerHTML = "<p>No records available in this module yet.</p>"; return; }
        const cols = [...new Set(filtered.flatMap(row=>Object.keys(row)))].slice(0,8);
        target.innerHTML = "<h3>"+esc(name[0].toUpperCase()+name.slice(1))+"</h3>"+(isStudentAdmin?"<p>Full student-record access: view, add, edit and delete student records. All stored fields are retained when editing.</p>":"")+"<div class='tablewrap'><table><thead><tr>"+cols.map(k=>"<th>"+esc(k)+"</th>").join("")+(["principal","vice_principal"].includes(role)?"<th>Action</th>":"")+"</tr></thead><tbody>"+filtered.map((row,index)=>"<tr>"+cols.map(k=>"<td>"+esc(row[k] ?? "—")+"</td>").join("")+(["principal","vice_principal"].includes(role)?"<td><button type='button' class='secondary' data-edit-record='"+index+"'>Edit</button>"+(isStudentAdmin?" <button type='button' class='danger' data-delete-record='"+index+"'>Delete</button>":"")+"</td>":"")+"</tr>").join("")+"</tbody></table></div>"+(["principal","vice_principal"].includes(role) && ["students","attendance","exams","homework","assessments","charges","payments"].includes(name) ? "<section class='panel' style='margin-top:14px'><h4>"+(isStudentAdmin?"Add / Edit Student Record":"Add / Edit Record")+"</h4><p>"+(isStudentAdmin?"Enter the complete student record as JSON. Existing fields are preserved when edited.":"Save records in this module. Deletion remains restricted by role.")+"</p><label>Record ID (admission number or unique ID)</label><input id='mj-principal-record-id' maxlength='150' placeholder='Enter unique record ID'><label>Record data (JSON)</label><textarea id='mj-principal-record-json' rows='7' style='width:100%;font-family:monospace' placeholder='{\"name\":\"Student name\",\"cls\":\"Class 1\"}'></textarea><button type='button' class='action' id='mj-principal-record-save'>Save Record</button><p id='mj-principal-record-status' role='status'></p></section>" : "");
        if(["principal","vice_principal"].includes(role) && target.querySelector("#mj-principal-record-save")){
          target.querySelectorAll("[data-edit-record]").forEach(button=>button.addEventListener("click",()=>{
            const row=rows[Number(button.dataset.editRecord)];
            target.querySelector("#mj-principal-record-id").value=row.id||row.adm||"";
            const copy={...row};delete copy.id;
            target.querySelector("#mj-principal-record-json").value=JSON.stringify(copy,null,2);
            target.querySelector("#mj-principal-record-status").textContent="Record loaded for editing.";
          }));
          if(name==="students"){
            target.querySelectorAll("[data-delete-record]").forEach(button=>button.addEventListener("click",async()=>{
              const row=rows[Number(button.dataset.deleteRecord)],recordId=row?.id||row?.adm||row?.admissionNo;
              if(!recordId)return;
              if(!confirm("Delete this student record?")||!confirm("Confirm again: permanently delete this student record?"))return;
              const status=target.querySelector("#mj-principal-record-status");status.textContent="Deleting…";
              try{await withTimeout(store.removePrincipalRecord("students",recordId),"Deleting student");status.textContent="Student record deleted.";buttonReload();}
              catch(error){status.textContent="Delete failed: "+error.message;}
            }));
          }
          target.querySelector("#mj-principal-record-save").addEventListener("click",async()=>{
            const status=target.querySelector("#mj-principal-record-status"),id=target.querySelector("#mj-principal-record-id").value.trim();
            if(!id){status.textContent="Enter a unique record ID.";return;}
            let data;try{data=JSON.parse(target.querySelector("#mj-principal-record-json").value);if(!data||typeof data!=="object"||Array.isArray(data))throw new Error();}catch{status.textContent="Enter valid JSON object data.";return;}
            status.textContent="Saving…";
            try{await withTimeout(store.putPrincipalRecord(name,id,data),"Saving "+name);status.textContent="Saved successfully.";const refreshed=await withTimeout(store.listScoped(name),"Refreshing "+name);const shown=refreshed.length;status.textContent="Saved successfully. "+shown+" records loaded.";buttonReload();}
            catch(error){status.textContent="Save failed: "+error.message;}
          });
        }
        function buttonReload(){const b=[...root.querySelectorAll("[data-module]")].find(x=>x.dataset.module===name);if(b)b.click();}
      } catch(error) { target.textContent = "Could not load records: " + error.message; }
    }));
    root.querySelector("#mj-role-logout").addEventListener("click",()=>signOut(auth));
  }

  async function bootstrapPrincipalStudentWorkspace(user, profile) {
    const role = profile.role;
    const store = createSchoolDataStore(db, { user, profile });
    const coreCollections = ["students","payments","attendance","exams","charges"];
    for (const name of COLLECTIONS) localStorage.setItem(name, "[]");
    for (const name of coreCollections) {
      const rows = await withTimeout(store.listScoped(name), "Loading " + name);
      localStorage.setItem(name, JSON.stringify(rows));
    }
    let saveQueue = Promise.resolve();
    window.mjCloudSave = (name, value, isObject = false) => {
      if (isObject) return Promise.resolve();
      if (name !== "students" || !Array.isArray(value)) {
        return Promise.reject(new Error("This account can save student records only."));
      }
      const snapshot = JSON.parse(JSON.stringify(value));
      const task = saveQueue.catch(() => {}).then(async () => {
        const existing = await store.listScoped("students");
        const nextIds = new Set(snapshot.map((row, index) => String(row?.id ?? row?.admissionNo ?? row?.adm ?? "students-" + index)));
        for (const row of existing) {
          if (!nextIds.has(String(row.id ?? row.admissionNo ?? row.adm))) {
            await store.removePrincipalRecord("students", row.id ?? row.admissionNo ?? row.adm);
          }
        }
        for (let i = 0; i < snapshot.length; i++) {
          const row = snapshot[i];
          if (!row || typeof row !== "object" || Array.isArray(row)) continue;
          const id = String(row.id ?? row.admissionNo ?? row.adm ?? "students-" + i);
          const data = { ...row }; delete data.id;
          await store.putPrincipalRecord("students", id, data);
        }
        const status = document.getElementById("mj-cloud-status");
        if (status) status.textContent = "Connected · Student records saved securely.";
      });
      saveQueue = task;
      task.catch(error => {
        const status = document.getElementById("mj-cloud-status");
        if (status) { status.textContent = "Cloud save failed: " + error.message; status.style.color = "#ffd2d2"; }
      });
      return task;
    };
    root.hidden = true;
    appRoot.hidden = false;
    appRoot.querySelectorAll("nav button[data-page]").forEach(button => {
      const allowed = button.dataset.page === "students";
      button.hidden = !allowed;
      button.classList.toggle("active", allowed);
    });
    appRoot.querySelectorAll("main > .page").forEach(page => {
      page.classList.toggle("active", page.id === "students");
      page.hidden = page.id !== "students";
    });
    const status = document.getElementById("mj-cloud-status");
    if (status) status.textContent = "Connected · " + (role === "principal" ? "Principal" : "Vice Principal") + " · Full Students tab access.";
    const signOutButton = document.getElementById("mj-signout");
    if (signOutButton) signOutButton.onclick = () => signOut(auth);
    window.mjSchoolAuth = { auth, db, user, profile };
    if (typeof window.refresh === "function") window.refresh();
    document.dispatchEvent(new CustomEvent("mj-cloud-ready"));
  }

  async function bootstrapOtherRole(user, profile) {
    if (!profile || profile.active !== true || !ROLE_COLLECTIONS[profile.role]) {
      throw new Error("This account is inactive or its role has not been enabled. Contact the Director.");
    }
    if (profile.role === "teacher" && (!Array.isArray(profile.assignedClasses) || !profile.assignedClasses.length)) {
      throw new Error("Your teacher account has no assigned classes. Contact the Director.");
    }
    if (profile.role === "student" && (!profile.admissionNo || !profile.className)) {
      throw new Error("Your student account needs an admission number and class. Ask the Director to update the account.");
    }
    const store = createSchoolDataStore(db, { user, profile });
    showRolePortal(user, profile, store);
  }

  function addDirectorAccountPanel(user) {
    if (document.getElementById("mj-account-admin")) return;
    const nav = appRoot.querySelector("nav");
    if (!nav) return;
    const panel = document.createElement("section");
    panel.id = "mj-account-admin";
    panel.className = "panel";
    panel.style.margin = "14px";
    panel.innerHTML = `
      <h3>School User Accounts</h3>
      <p class="muted">Create individual Principal, Vice Principal, Teacher and Student logins. Login ID is entered at sign-in; password is set by the Director.</p>
      <form id="mj-create-account">
        <div class="grid">
          <div><label>Role</label><select id="mj-new-role" required><option value="principal">Principal</option><option value="vice_principal">Vice Principal</option><option value="teacher">Teacher</option><option value="student">Student</option></select></div>
          <div><label>Full Name</label><input id="mj-new-name" required maxlength="100"></div>
          <div><label>Login ID (Employee ID / Admission No.)</label><input id="mj-new-login" required maxlength="60" autocomplete="off"></div>
          <div><label>Temporary Password (min. 6 characters)</label><input id="mj-new-password" type="password" required minlength="6" autocomplete="new-password"></div>
          <div id="mj-class-wrap"><label>Assigned Classes (comma separated)</label><input id="mj-new-classes" placeholder="Class 5, Class 6"></div>
          <div id="mj-subject-wrap"><label>Assigned Subjects (comma separated)</label><input id="mj-new-subjects" placeholder="Mathematics, Science"></div>
        </div>
        <button class="action" type="submit">Create Account</button>
        <p id="mj-account-status" role="status"></p>
      </form>
      <div class="tablewrap"><table><thead><tr><th>Name</th><th>Login ID</th><th>Role</th><th>Classes</th><th>Subjects</th><th>Status</th><th>Action</th></tr></thead><tbody id="mj-account-list"></tbody></table></div>`;
    const dashboard = appRoot.querySelector("#dashboard");
    if (dashboard) dashboard.appendChild(panel);
    const permissionPanel = document.createElement('section');
    permissionPanel.id = 'mj-role-permissions'; permissionPanel.className = 'panel'; permissionPanel.style.margin = '14px';
    permissionPanel.innerHTML = '<h3>Role & Module Permissions</h3><p class="muted">Select the modules each role can see. Director access is always unrestricted. Changes apply after the user signs in again or refreshes.</p><label>Role</label><select id="mj-perm-role"><option value="principal">Principal</option><option value="vice_principal">Vice Principal</option><option value="teacher">Teacher</option><option value="student">Student</option></select><div id="mj-perm-list" class="grid" style="margin:12px 0"></div><button type="button" class="action" id="mj-perm-save">Save permissions</button><p id="mj-perm-status" role="status"></p>';
    if (dashboard) dashboard.appendChild(permissionPanel);
    const permCatalog = ['students','attendance','exams','homework','assessments','charges','payments','studentClosures','schoolHolidays','otherStaffAttendance','teacherAttendance','adminAttendance','leaveRequests'];
    const permDefaults = {principal:['students','attendance','exams','homework','assessments','charges','payments','studentClosures','otherStaffAttendance','teacherAttendance','adminAttendance','leaveRequests'],vice_principal:['attendance','exams','homework','assessments','studentClosures','otherStaffAttendance','teacherAttendance','adminAttendance','leaveRequests'],teacher:['attendance','exams','homework','assessments','studentClosures','schoolHolidays','adminAttendance','leaveRequests'],student:['attendance','exams','homework','assessments','charges','payments','studentClosures']};
    const permLabels = {students:'Student Records',attendance:'Attendance',exams:'Examinations',homework:'Assignments',assessments:'Assessments',charges:'Fee Charges',payments:'Fee Payments',studentClosures:'Student Holiday & Closure Notices',schoolHolidays:'Teacher Holiday Calendar',otherStaffAttendance:'Non-teaching Staff Attendance',teacherAttendance:'Teacher Attendance (On Behalf)',adminAttendance:'My Daily Attendance',leaveRequests:'Leave Applications'};
    const permRole = permissionPanel.querySelector('#mj-perm-role'), permList = permissionPanel.querySelector('#mj-perm-list'), permStatus = permissionPanel.querySelector('#mj-perm-status');
    const loadPerms = async () => { let chosen = permDefaults[permRole.value]; permStatus.textContent = 'Loading permissions…'; try { const snap = await getDoc(doc(db,'schoolDataFresh2027','rolePermissions','records',permRole.value)); if (snap.exists() && Array.isArray(snap.data().modules)) chosen = snap.data().modules; } catch(e) { permStatus.textContent = 'Could not load saved settings: '+e.message; } permList.innerHTML = permCatalog.map(n => '<label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-perm="'+n+'" '+(chosen.includes(n)?'checked':'')+'> '+permLabels[n]+'</label>').join(''); if (!permStatus.textContent.startsWith('Could not')) permStatus.textContent = 'Current permissions loaded.'; };
    permRole.addEventListener('change',loadPerms); loadPerms();
    permissionPanel.querySelector('#mj-perm-save').addEventListener('click',async()=>{ const modules = Array.from(permList.querySelectorAll('[data-perm]:checked')).map(x=>x.dataset.perm); permStatus.textContent='Saving…'; try { await setDoc(doc(db,'schoolDataFresh2027','rolePermissions','records',permRole.value),{role:permRole.value,modules:modules,updatedAt:new Date().toISOString(),updatedBy:user.uid}); permStatus.textContent='Saved successfully. The role will see '+modules.length+' selected modules after refresh/sign-in.'; } catch(e) { permStatus.textContent='Save failed: '+e.message; } });
    const roleField=panel.querySelector("#mj-new-role");
    const toggle=()=>{panel.querySelector("#mj-class-wrap").hidden=roleField.value!=="teacher";panel.querySelector("#mj-subject-wrap").hidden=roleField.value!=="teacher";};
    roleField.addEventListener("change",toggle); toggle();
    panel.querySelector("#mj-create-account").addEventListener("submit",async event=>{
      event.preventDefault();
      const status=panel.querySelector("#mj-account-status");
      const role=roleField.value, name=panel.querySelector("#mj-new-name").value.trim();
      const login=panel.querySelector("#mj-new-login").value.trim();
      const password=panel.querySelector("#mj-new-password").value;
      if(!/^[A-Za-z0-9._-]{2,60}$/.test(login)){status.textContent="Login ID must use 2–60 letters, numbers, dots, underscores or hyphens.";return;}
      const email=loginEmail(login);
      const assignedClasses=panel.querySelector("#mj-new-classes").value.split(",").map(x=>x.trim()).filter(Boolean);
      const assignedSubjects=panel.querySelector("#mj-new-subjects").value.split(",").map(x=>x.trim()).filter(Boolean);
      if(role==="teacher" && (!assignedClasses.length || !assignedSubjects.length)){status.textContent="Teachers must have at least one assigned class and subject.";return;}
      status.textContent="Creating account…";
      let secondaryApp;
      try{
        secondaryApp=initializeApp(firebaseConfig,"mj-account-"+Date.now());
        const secondaryAuth=getAuth(secondaryApp);
        const credential=await withTimeout(createUserWithEmailAndPassword(secondaryAuth,email,password),"Account creation");
        let studentClassName="";
        if(role==="student"){
          const studentSnap=await withTimeout(getDoc(doc(db,"schoolDataFresh2027","students","records",login)),"Finding student class");
          if(!studentSnap.exists()) throw new Error("Student record not found in cloud. Add/import the student first, then create this login.");
          const studentData=studentSnap.data(); studentClassName=String(studentData.className||studentData.cls||"").trim();
          if(!studentClassName) throw new Error("Student class is missing from the student record. Update the student record first.");
        }
        const profile={displayName:name,role,active:true,loginId:login,assignedClasses:role==="teacher"?assignedClasses:[],assignedSubjects:role==="teacher"?assignedSubjects:[],...(role==="student"?{admissionNo:login,className:studentClassName}:{}),createdAt:serverTimestamp(),createdBy:user.uid};
        await withTimeout(setDoc(doc(db,"users",credential.user.uid),profile),"Saving account profile");
        await signOut(secondaryAuth);
        status.textContent="Account created. Login ID: "+login;
        event.target.reset(); toggle(); await loadAccountList();
      }catch(error){status.textContent="Account creation failed: "+(error.code==="auth/email-already-in-use"?"This Login ID already exists.":error.message);}
      finally{if(secondaryApp){try{await deleteApp(secondaryApp);}catch{}}}
    });
    async function loadAccountList(){
      const body=panel.querySelector("#mj-account-list");
      try{
        const snap=await getDocs(collection(db,"users"));
        const rows=snap.docs.map(d=>({id:d.id,...d.data()})).filter(p=>p.role!=="director");
        for(const p of rows){
          if(p.role==="student" && p.admissionNo && !p.className){
            const studentSnap=await getDoc(doc(db,"schoolDataFresh2027","students","records",String(p.admissionNo)));
            if(studentSnap.exists()){
              const studentData=studentSnap.data();
              const className=String(studentData.className||studentData.cls||"").trim();
              if(className){await setDoc(doc(db,"users",p.id),{className,updatedAt:serverTimestamp(),updatedBy:user.uid},{merge:true});p.className=className;}
            }
          }
        }
        body.innerHTML=rows.map(p=>{
          const classes=Array.isArray(p.assignedClasses)?p.assignedClasses.join(", "):"";
          const subjects=Array.isArray(p.assignedSubjects)?p.assignedSubjects.join(", "):"";
          return "<tr data-user-id='"+esc(p.id)+"'>"+
            "<td><input class='mj-edit-name' value='"+esc(p.displayName||"")+"' aria-label='Name'></td>"+
            "<td><code>"+esc(p.loginId||p.admissionNo||"")+"</code></td>"+
            "<td><select class='mj-edit-role' aria-label='Role'>"+Object.entries(ROLE_LABELS).filter(([r])=>r!=="director").map(([r,label])=>"<option value='"+r+"' "+(p.role===r?"selected":"")+">"+label+"</option>").join("")+"</select></td>"+
            "<td><input class='mj-edit-classes' value='"+esc(classes)+"' placeholder='Assigned classes' aria-label='Assigned classes'></td>"+
            "<td><input class='mj-edit-subjects' value='"+esc(subjects)+"' placeholder='Assigned subjects' aria-label='Assigned subjects'></td>"+
            "<td><label><input class='mj-edit-active' type='checkbox' "+(p.active===true?"checked":"")+"> Active</label></td>"+
            "<td><button type='button' class='secondary mj-save-user'>Save</button></td></tr>";
        }).join("") || "<tr><td colspan='7'>No accounts created yet.</td></tr>";
        body.querySelectorAll(".mj-save-user").forEach(button=>button.addEventListener("click",async()=>{
          const tr=button.closest("tr"), uid=tr.dataset.userId, status=panel.querySelector("#mj-account-status");
          const role=tr.querySelector(".mj-edit-role").value;
          const assignedClasses=tr.querySelector(".mj-edit-classes").value.split(",").map(x=>x.trim()).filter(Boolean);
          const assignedSubjects=tr.querySelector(".mj-edit-subjects").value.split(",").map(x=>x.trim()).filter(Boolean);
          if(role==="teacher" && (!assignedClasses.length || !assignedSubjects.length)){status.textContent="Teacher accounts need at least one assigned class and subject.";return;}
          status.textContent="Saving role and permissions…"; button.disabled=true;
          try{
            await withTimeout(setDoc(doc(db,"users",uid),{
              displayName:tr.querySelector(".mj-edit-name").value.trim(),
              role, active:tr.querySelector(".mj-edit-active").checked,
              assignedClasses:role==="teacher"?assignedClasses:[],
              assignedSubjects:role==="teacher"?assignedSubjects:[],
              updatedAt:serverTimestamp(), updatedBy:user.uid
            },{merge:true}),"Updating user permissions");
            status.textContent="Account updated. New permissions apply at the next sign-in.";
          }catch(error){status.textContent="Could not update account: "+error.message;}
          finally{button.disabled=false;}
        }));
      }catch(error){body.innerHTML="<tr><td colspan='7'>Could not load account list: "+esc(error.message)+"</td></tr>";}
    }
    loadAccountList();
  }

  async function bootstrapDirector(user) {
    const userRef = doc(db, "users", user.uid);
    let profileSnap = await withTimeout(getDoc(userRef), "Director profile check");
    if (user.uid === DIRECTOR_UID &&
        (!profileSnap.exists() || profileSnap.data().active !== true || profileSnap.data().role !== "director")) {
      await withTimeout(setDoc(userRef, {
        displayName: "School Director", role: "director", active: true,
        assignedClasses: [], assignedSubjects: [],
        createdAt: profileSnap.exists() && profileSnap.data().createdAt ? profileSnap.data().createdAt : serverTimestamp()
      }, { merge: true }), "Director profile setup");
      profileSnap = await withTimeout(getDoc(userRef), "Director profile reload");
    }
    if (!profileSnap.exists() || profileSnap.data().active !== true || profileSnap.data().role !== "director") {
      throw new Error("This account is not an active Director account. School staff access will be enabled after role permissions are completed.");
    }

    const profile = profileSnap.data();
    const store = createSchoolDataStore(db, { user, profile });
    window.mjAttendanceAdmin = { list: () => store.listTeacherAttendanceRequests(), review: (id, decision, reason) => store.reviewTeacherAttendanceRequest(id, decision, reason) };
    document.dispatchEvent(new CustomEvent("mj-cloud-ready"));
    const status = document.getElementById("mj-cloud-status");
    if (status) status.textContent = "Connecting to secure school records…";

    // Import existing browser records only when the matching cloud collection is empty.
    for (const name of COLLECTIONS) {
      const liveStatus = document.getElementById("mj-auth-message");
      if (liveStatus) liveStatus.textContent = "Checking cloud records: " + name + "…";
      const cloudRows = await withTimeout(store.list(name), "Reading " + name);
      let localRaw = localStorage.getItem(name);
      // Older attendance entries may contain original camera photos larger than
      // Firestore's per-field/document limit. Keep the attendance records and times,
      // but drop only oversized legacy image data before the one-time import.
      if (name === "teacherAttendance" && localRaw) {
        try {
          const legacyRows = JSON.parse(localRaw);
          if (Array.isArray(legacyRows)) {
            let cleaned = false;
            for (const row of legacyRows) {
              if (!row || typeof row !== "object") continue;
              for (const field of ["inPhoto", "outPhoto"]) {
                if (typeof row[field] === "string" && row[field].length > 260000) {
                  row[field] = "";
                  cleaned = true;
                }
              }
            }
            if (cleaned) {
              localRaw = JSON.stringify(legacyRows);
              localStorage.setItem(name, localRaw);
              console.warn("Removed oversized legacy teacher attendance photo data; attendance dates and times were preserved.");
            }
          }
        } catch (error) {
          console.warn("Could not inspect legacy teacher attendance photos.", error);
        }
      }
      if (cloudRows.length === 0 && localRaw) {
        const result = await withTimeout(store.importLocalCollection(name, name), "Importing " + name);
        if (result.imported) console.info("Imported", result.imported, "records into", name);
      }
    }

    // Load the cloud copy before the school application becomes visible.
    for (const name of COLLECTIONS) {
      const liveStatus = document.getElementById("mj-auth-message");
      if (liveStatus) liveStatus.textContent = "Loading school records: " + name + "…";
      const rows = await withTimeout(store.list(name), "Loading " + name);
      localStorage.setItem(name, JSON.stringify(rows));
    }
    let cloudSettings = await store.list("schoolSettings");
    for (const key of ["classFees", "numberCounters"]) {
      const setting = cloudSettings.find(row => row.id === "legacy_" + key);
      if (setting && setting.value && typeof setting.value === "object") {
        localStorage.setItem(key, JSON.stringify(setting.value));
      } else {
        const localValue = localStorage.getItem(key);
        if (localValue) {
          let parsed;
          try { parsed = JSON.parse(localValue); } catch { parsed = null; }
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            await store.put("schoolSettings", "legacy_" + key, { value: parsed, updatedAt: new Date().toISOString() });
          }
        }
      }
    }

    // Serialize writes per collection. The UI keeps a synchronous local cache,
    // so multiple quick edits can otherwise start overlapping full-collection syncs.
    // A later save waits for the earlier one and then writes the newest snapshot.
    const cloudSaveQueues = new Map();
    window.mjCloudSave = (key, value, isObject = false) => {
      const queueKey = isObject ? "schoolSettings:" + key : key;
      const previous = cloudSaveQueues.get(queueKey) || Promise.resolve();
      const task = previous.catch(() => {}).then(async () => {
        if (isObject) {
          await store.put("schoolSettings", "legacy_" + key, { value, updatedAt: new Date().toISOString() });
          if (status) status.textContent = "School settings saved to secure cloud storage.";
          return;
        }
        if (!COLLECTIONS.includes(key) || !Array.isArray(value)) return;
        const existing = await store.list(key);
        const nextIds = new Set(value.map((row, index) => String(row?.id ?? row?.admissionNo ?? row?.adm ?? key + "-" + index)));
        const stale = existing.filter(row => !nextIds.has(String(row.id)));
        for (const row of stale) await store.remove(key, row.id);
        for (let i = 0; i < value.length; i++) {
          const row = value[i];
          if (!row || typeof row !== "object" || Array.isArray(row)) continue;
          const id = String(row.id ?? row.admissionNo ?? row.adm ?? key + "-" + i);
          await store.put(key, id, row);
        }
        if (status) status.textContent = "All changes saved to secure cloud storage.";
      });
      cloudSaveQueues.set(queueKey, task);
      task.then(
        () => { if (cloudSaveQueues.get(queueKey) === task) cloudSaveQueues.delete(queueKey); },
        () => { if (cloudSaveQueues.get(queueKey) === task) cloudSaveQueues.delete(queueKey); }
      );
      return task;
    };

    const signOutButton = document.getElementById("mj-signout");
    if (signOutButton) signOutButton.onclick = () => signOut(auth);
    window.mjRecordAdmin = {
      collections: COLLECTIONS.slice(),
      list: name => store.list(name),
      put: (name,id,data) => store.put(name,id,data),
      remove: (name,id) => store.remove(name,id)
    };
    const adminPanel=document.getElementById("directorRecordAdmin");
    if(adminPanel){
      const collectionSelect=adminPanel.querySelector("#directorRecordCollection");
      const searchInput=adminPanel.querySelector("#directorRecordSearch");
      const listBox=adminPanel.querySelector("#directorRecordList");
      const idInput=adminPanel.querySelector("#directorRecordId");
      const jsonInput=adminPanel.querySelector("#directorRecordJson");
      const status=adminPanel.querySelector("#directorRecordStatus");
      collectionSelect.innerHTML=COLLECTIONS.map(n=>"<option value='"+esc(n)+"'>"+esc(n)+"</option>").join("");
      let loaded=[];
      const render=()=>{
        const q=searchInput.value.trim().toLowerCase();
        const rows=loaded.filter(x=>!q||(String(x.id||"")+" "+JSON.stringify(x)).toLowerCase().includes(q));
        listBox.innerHTML="<table><thead><tr><th>Record ID</th><th>Record preview</th><th>Actions</th></tr></thead><tbody>"+rows.map(x=>"<tr><td><code>"+esc(x.id)+"</code></td><td>"+esc(JSON.stringify(x).slice(0,220))+"</td><td><button type='button' class='secondary' data-record-edit='"+esc(x.id)+"'>Edit</button> <button type='button' class='danger' data-record-delete='"+esc(x.id)+"'>Delete</button></td></tr>").join("")+"</tbody></table><p>"+rows.length+" of "+loaded.length+" records</p>";
      };
      const load=async()=>{status.textContent="Loading records…";try{loaded=await withTimeout(store.list(collectionSelect.value),"Loading records");render();status.textContent="Loaded "+loaded.length+" records from "+collectionSelect.value+".";}catch(e){status.textContent="Could not load records: "+e.message;}};
      adminPanel.querySelector("#directorLoadRecords").addEventListener("click",load);
      searchInput.addEventListener("input",render);
      collectionSelect.addEventListener("change",()=>{loaded=[];listBox.innerHTML="";status.textContent="Select Load Records to view this collection.";});
      listBox.addEventListener("click",async event=>{
        const edit=event.target.closest("[data-record-edit]");
        if(edit){const row=loaded.find(x=>String(x.id)===edit.dataset.recordEdit);if(row){idInput.value=row.id;const copy={...row};delete copy.id;jsonInput.value=JSON.stringify(copy,null,2);status.textContent="Record loaded for editing. Save / Update Record to apply changes.";}return;}
        const del=event.target.closest("[data-record-delete]");if(!del)return;
        const id=del.dataset.recordDelete,collection=collectionSelect.value,row=loaded.find(x=>String(x.id)===id);if(!row)return;
        if(!confirm("DELETE VERIFICATION 1 OF 2\n\nCollection: "+collection+"\nRecord ID: "+id+"\n\nThis permanently deletes this record. Continue?"))return;
        const typed=prompt("DELETE VERIFICATION 2 OF 2\n\nType DELETE to permanently remove record "+id+".");
        if(typed!=="DELETE"){status.textContent="Deletion cancelled. Confirmation text did not match.";return;}
        if(!confirm("Final confirmation: permanently delete "+id+" from "+collection+"?")){status.textContent="Deletion cancelled.";return;}
        try{await withTimeout(store.remove(collection,id),"Deleting record");loaded=loaded.filter(x=>String(x.id)!==id);render();status.textContent="Record "+id+" deleted from "+collection+".";}catch(e){status.textContent="Delete failed: "+e.message;}
      });
      adminPanel.querySelector("#directorSaveRecord").addEventListener("click",async()=>{
        const collection=collectionSelect.value,id=idInput.value.trim();if(!id){status.textContent="Enter a unique record ID.";return;}
        let data;try{data=JSON.parse(jsonInput.value);}catch(e){status.textContent="Invalid JSON: "+e.message;return;}
        if(!data||typeof data!=="object"||Array.isArray(data)){status.textContent="Record data must be a JSON object.";return;}
        delete data.id;
        const exists=loaded.some(x=>String(x.id)===id);if(exists&&!confirm("Update existing "+collection+" record "+id+"?"))return;
        try{await withTimeout(store.put(collection,id,data),"Saving record");await load();status.textContent="Record "+id+" saved successfully to "+collection+".";}catch(e){status.textContent="Save failed: "+e.message;}
      });
      adminPanel.querySelector("#directorClearRecord").addEventListener("click",()=>{idInput.value="";jsonInput.value="";status.textContent="Editor cleared.";});
    }
    window.mjSchoolAuth = { auth, db, user, profile };
    appRoot.hidden = false;
    root.hidden = true;
    if (status) status.textContent = "Connected · Cloud records loaded.";
    if (typeof window.refresh === "function") window.refresh();
    addDirectorAccountPanel(user);
    if (typeof window.renderTeacherModule === "function") window.renderTeacherModule();
  }

  renderLogin();
  onAuthStateChanged(auth, async user => {
    if (!user) {
      appRoot.hidden = true;
      renderLogin(pendingAuthError);
      pendingAuthError = "";
      return;
    }
    try {
      const liveStatus = document.getElementById("mj-auth-message");
      if (liveStatus) liveStatus.textContent = "Signed in. Verifying your school role…";
      const profileSnap = await withTimeout(getDoc(doc(db, "users", user.uid)), "Account profile check");
      const profile = profileSnap.exists() ? profileSnap.data() : null;
      if (user.uid === DIRECTOR_UID || profile?.role === "director") await bootstrapDirector(user);
      else await bootstrapOtherRole(user, profile);
    } catch (error) {
      appRoot.hidden = true;
      pendingAuthError = error.message;
      if (auth.currentUser) await signOut(auth);
      else renderLogin(pendingAuthError);
    }
  });
}
