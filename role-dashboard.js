import { collection, doc, getDocs, query, where } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { createSchoolDataStore } from "./firestore-data.js?v=20261213-role-v1";

const classes = ["Play House","Nursery","LKG","UKG",...Array.from({length:10},(_,i)=>"Class "+(i+1))];
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money = value => "₹" + Number(value || 0).toLocaleString("en-IN",{minimumFractionDigits:2,maximumFractionDigits:2});
const message = (id, value) => { const node=document.getElementById(id); if(node) node.textContent=value; };

export async function mountRoleDashboard({db,user,profile,root,safeName,signOut}) {
  const role = profile.role;
  const store = createSchoolDataStore(db,{user,profile});
  const displayRole = ({vice_principal:"Vice Principal",parent:"Parent",student:"Student",accountant:"Accountant"})[role] || role[0].toUpperCase()+role.slice(1);
  const ownAdmission = String(profile.admissionNo || "").trim();
  root.hidden = false;
  root.innerHTML = `
    <section class="mj-auth-card" style="max-width:980px;max-height:94vh;overflow:auto">
      <h2>M.J. International School</h2>
      <p>Welcome, <b>${escapeHtml(safeName)}</b> · ${escapeHtml(displayRole)}</p>
      <p id="role-status" role="status">Loading your authorised school records…</p>
      <div id="role-summary" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px"></div>
      <div id="role-workspace"></div>
      <button type="button" class="secondary" id="role-refresh">Refresh</button>
      <button type="button" class="action" id="role-logout">Sign out</button>
    </section>`;
  const workspace = document.getElementById("role-workspace");
  const summary = document.getElementById("role-summary");
  const status = document.getElementById("role-status");
  const tile = (label,value) => '<div style="border:1px solid #dce4ee;border-radius:9px;padding:12px;background:#f8fafc"><small>'+escapeHtml(label)+'</small><div style="font-size:24px;font-weight:700">'+escapeHtml(value)+'</div></div>';
  const renderRows = rows => {
    if (!rows.length) return "<p>No records available.</p>";
    return '<div style="overflow:auto"><table style="width:100%;border-collapse:collapse;min-width:520px"><thead><tr><th>Admission No.</th><th>Student</th><th>Class</th><th>Section</th></tr></thead><tbody>'+
      rows.map(r=>'<tr><td>'+escapeHtml(r.admissionNo||r.adm||r.id)+'</td><td>'+escapeHtml(r.studentName||r.name)+'</td><td>'+escapeHtml(r.className||r.class||r.cls)+'</td><td>'+escapeHtml(r.section)+'</td></tr>').join("")+
      '</tbody></table></div>';
  };
  async function load() {
    status.textContent = "Loading authorised records…";
    summary.innerHTML = "";
    workspace.innerHTML = "";
    try {
      if (role === "parent" || role === "student") {
        if (!ownAdmission) throw new Error("Your account is missing its admission number. Please contact the Director.");
        const [studentsByAdmission,studentsByLegacy,chargesByAdmission,chargesByLegacy,paymentsByAdmission,paymentsByLegacy,examsByAdmission,examsByLegacy] = await Promise.all([
          store.listWhere("students","admissionNo","==",ownAdmission),
          store.listWhere("students","adm","==",ownAdmission),
          store.listWhere("charges","admissionNo","==",ownAdmission),
          store.listWhere("charges","adm","==",ownAdmission),
          store.listWhere("payments","admissionNo","==",ownAdmission),
          store.listWhere("payments","adm","==",ownAdmission),
          store.listWhere("exams","admissionNo","==",ownAdmission),
          store.listWhere("exams","adm","==",ownAdmission)
        ]);
        const unique = rows => [...new Map(rows.map(row=>[row.id,row])).values()];
        const students=unique([...studentsByAdmission,...studentsByLegacy]);
        const charges=unique([...chargesByAdmission,...chargesByLegacy]);
        const payments=unique([...paymentsByAdmission,...paymentsByLegacy]);
        const exams=unique([...examsByAdmission,...examsByLegacy]);
        const student = students[0];
        if (!student) throw new Error("No student record is linked to admission number "+ownAdmission+". Contact the school office.");
        const paidByCharge = new Map();
        payments.forEach(p=>paidByCharge.set(p.chargeId,(paidByCharge.get(p.chargeId)||0)+Number(p.amount||0)));
        const due = charges.reduce((sum,c)=>sum+Math.max(0,Number(c.amount||0)-(paidByCharge.get(c.id)||0)),0);
        summary.innerHTML = tile("Student",student.studentName||student.name||"—")+tile("Class",student.className||student.class||"—")+tile("Invoices",charges.length)+tile("Outstanding",money(due));
        workspace.innerHTML = '<h3>Student details</h3>'+renderRows(students)+
          '<h3>Fee account</h3><div style="overflow:auto"><table style="width:100%;border-collapse:collapse;min-width:520px"><thead><tr><th>Invoice</th><th>Period</th><th>Amount</th><th>Paid</th><th>Balance</th><th>Due date</th></tr></thead><tbody>'+
          charges.map(c=>{const paid=paidByCharge.get(c.id)||0;return '<tr><td>'+escapeHtml(c.invoiceNo||c.id)+'</td><td>'+escapeHtml(c.period||c.month||"")+'</td><td>'+money(c.amount)+'</td><td>'+money(paid)+'</td><td>'+money(Math.max(0,Number(c.amount||0)-paid))+'</td><td>'+escapeHtml(c.dueDate||"")+'</td></tr>';}).join("")+
          '</tbody></table></div><h3>Payment history</h3><ul>'+payments.slice().sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))).map(p=>'<li>'+escapeHtml(p.receiptNo||p.id)+' · '+escapeHtml(p.date||"")+' · '+money(p.amount)+' · '+escapeHtml(p.mode||"")+'</li>').join("")+'</ul><h3>Examination results</h3><div style="overflow:auto"><table style="width:100%;border-collapse:collapse;min-width:420px"><thead><tr><th>Exam</th><th>Subject</th><th>Marks</th><th>Maximum</th></tr></thead><tbody>'+exams.map(x=>'<tr><td>'+escapeHtml(x.exam||x.examName||"")+'</td><td>'+escapeHtml(x.subject||"")+'</td><td>'+escapeHtml(x.marks??"")+'</td><td>'+escapeHtml(x.maxMarks??"")+'</td></tr>').join("")+'</tbody></table></div>';
        status.textContent = "Connected. Showing only records linked to admission number "+ownAdmission+".";
        return;
      }
      if (role === "teacher") {
        const assigned = Array.isArray(profile.assignedClasses)?profile.assignedClasses:[];
        const subjects = Array.isArray(profile.assignedSubjects)?profile.assignedSubjects:[];
        if (!assigned.length) throw new Error("No classes are assigned to your account. Please contact the Director.");
        const [students,attendance] = await Promise.all([
          store.listWhere("classRoster","className",assigned.length===1?"==":"in",assigned.length===1?assigned[0]:assigned),
          store.listWhere("attendance","className",assigned.length===1?"==":"in",assigned.length===1?assigned[0]:assigned)
        ]);
        summary.innerHTML = tile("Assigned classes",assigned.length)+tile("Students",students.length)+tile("Attendance entries",attendance.length)+tile("Subjects",subjects.length);
        workspace.innerHTML = '<h3>My students</h3>'+renderRows(students)+
          '<h3>Record attendance</h3><form id="teacher-attendance-form"><label>Student<select id="ta-student" required><option value="">Select student</option>'+students.map(s=>'<option value="'+escapeHtml(s.admissionNo||s.adm||s.id)+'">'+escapeHtml(s.studentName||s.name)+' · '+escapeHtml(s.className||s.class||"")+'</option>').join("")+'</select></label><label>Date<input id="ta-date" type="date" required value="'+new Date().toISOString().slice(0,10)+'"></label><label>Status<select id="ta-status"><option>Present</option><option>Absent</option><option>Late</option></select></label><button class="action">Save attendance</button><p id="ta-message" role="status"></p></form>'+
          '<h3>Assign homework</h3><form id="teacher-homework-form"><label>Class<select id="hw-class">'+assigned.map(c=>'<option>'+escapeHtml(c)+'</option>').join("")+'</select></label><label>Subject<select id="hw-subject">'+subjects.map(c=>'<option>'+escapeHtml(c)+'</option>').join("")+'</select></label><label>Homework / instructions<textarea id="hw-text" rows="3" required maxlength="2000"></textarea></label><label>Due date<input id="hw-due" type="date"></label><button class="action">Save homework</button><p id="hw-message" role="status"></p></form><h3>Enter examination marks</h3><form id="teacher-exam-form"><label>Student<select id="ex-student" required><option value="">Select student</option>'+students.map(s=>'<option value="'+escapeHtml(s.admissionNo||s.adm||s.id)+'">'+escapeHtml(s.studentName||s.name)+'</option>').join("")+'</select></label><label>Examination<input id="ex-name" required maxlength="80" placeholder="Annual Examination"></label><label>Subject<select id="ex-subject">'+subjects.map(c=>'<option>'+escapeHtml(c)+'</option>').join("")+'</select></label><label>Marks obtained<input id="ex-marks" type="number" min="0" step="0.5" required></label><label>Maximum marks<input id="ex-max" type="number" min="1" step="0.5" value="100" required></label><button class="action">Save marks</button><p id="ex-message" role="status"></p></form>';
        document.getElementById("teacher-attendance-form").addEventListener("submit",async e=>{
          e.preventDefault();
          const adm=document.getElementById("ta-student").value;
          const student=students.find(s=>String(s.admissionNo||s.adm||s.id)===adm);
          if(!student){message("ta-message","Select a valid assigned student.");return;}
          const date=document.getElementById("ta-date").value;
          const id="ATT-"+date+"-"+adm;
          try {
            await store.put("attendance",id,{admissionNo:adm,adm,className:student.className||student.class||"",date,status:document.getElementById("ta-status").value,markedBy:user.uid});
            message("ta-message","Attendance saved.");
            const refreshed=await store.listWhere("attendance","className",assigned.length===1?"==":"in",assigned.length===1?assigned[0]:assigned);
            summary.innerHTML=tile("Assigned classes",assigned.length)+tile("Students",students.length)+tile("Attendance entries",refreshed.length)+tile("Subjects",subjects.length);
          } catch(error){message("ta-message","Could not save attendance: "+error.message);}
        });
        document.getElementById("teacher-homework-form").addEventListener("submit",async e=>{
          e.preventDefault();
          const id="HW-"+Date.now();
          const data={className:document.getElementById("hw-class").value,subject:document.getElementById("hw-subject").value,instructions:document.getElementById("hw-text").value.trim(),dueDate:document.getElementById("hw-due").value,createdAt:new Date().toISOString(),createdBy:user.uid};
          try{await store.put("homework",id,data);message("hw-message","Homework saved.");e.target.reset();}
          catch(error){message("hw-message","Could not save homework: "+error.message);}
        });
        document.getElementById("teacher-exam-form").addEventListener("submit",async e=>{
          e.preventDefault();
          const adm=document.getElementById("ex-student").value;
          const student=students.find(s=>String(s.admissionNo||s.adm||s.id)===adm);
          const subject=document.getElementById("ex-subject").value;
          const exam=document.getElementById("ex-name").value.trim();
          const marks=Number(document.getElementById("ex-marks").value);
          const maxMarks=Number(document.getElementById("ex-max").value);
          if(!student||!subjects.includes(subject)||!Number.isFinite(marks)||!Number.isFinite(maxMarks)||maxMarks<=0||marks<0||marks>maxMarks){message("ex-message","Check the student, assigned subject and marks range.");return;}
          const id="EX-"+encodeURIComponent(exam)+"-"+encodeURIComponent(adm)+"-"+encodeURIComponent(subject);
          const data={admissionNo:adm,adm,className:student.className||student.class||"",exam,subject,marks,maxMarks,enteredBy:user.uid,updatedAt:new Date().toISOString()};
          try{await store.put("exams",id,data);message("ex-message","Examination marks saved.");}
          catch(error){message("ex-message","Could not save marks: "+error.message);}
        });
        status.textContent = "Connected. Showing only your assigned classes and subjects.";
        return;
      }
      if (role === "accountant") {
        const [charges,payments] = await Promise.all([
          store.list("charges"),store.list("payments")
        ]);
        const paidByCharge=new Map();
        payments.forEach(p=>paidByCharge.set(p.chargeId,(paidByCharge.get(p.chargeId)||0)+Number(p.amount||0)));
        const outstanding=charges.reduce((sum,c)=>sum+Math.max(0,Number(c.amount||0)-(paidByCharge.get(c.id)||0)),0);
        const billedStudents = new Set(charges.map(c=>c.admissionNo||c.adm).filter(Boolean)).size;
        summary.innerHTML=tile("Students with invoices",billedStudents)+tile("Invoices",charges.length)+tile("Payments",payments.length)+tile("Outstanding",money(outstanding));
        const open=charges.filter(c=>Number(c.amount||0)>(paidByCharge.get(c.id)||0));
        workspace.innerHTML='<h3>Collect fee</h3><form id="accountant-payment-form"><label>Invoice<select id="ap-invoice" required><option value="">Select invoice</option>'+open.map(c=>'<option value="'+escapeHtml(c.id)+'">'+escapeHtml(c.invoiceNo||c.id)+' · '+escapeHtml(c.studentName||c.adm)+' · Balance '+money(Number(c.amount||0)-(paidByCharge.get(c.id)||0))+'</option>').join("")+'</select></label><label>Amount received (₹)<input id="ap-amount" type="number" min="0.01" step="0.01" required></label><label>Payment date<input id="ap-date" type="date" required value="'+new Date().toISOString().slice(0,10)+'"></label><label>Mode<select id="ap-mode"><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Debit Card</option><option>Credit Card</option><option>Cheque</option></select></label><label>Reference<input id="ap-ref" maxlength="100"></label><button class="action">Save payment</button><p id="ap-message" role="status"></p></form><p>Student identity records are not available to the accountant role. Invoice details provide the admission number and student name needed for fee collection.</p>';
        document.getElementById("accountant-payment-form").addEventListener("submit",async e=>{
          e.preventDefault();
          const charge=charges.find(c=>c.id===document.getElementById("ap-invoice").value);
          const amount=Number(document.getElementById("ap-amount").value);
          if(!charge){message("ap-message","Select an invoice.");return;}
          const already=paidByCharge.get(charge.id)||0;
          if(!Number.isFinite(amount)||amount<=0||amount>Number(charge.amount||0)-already){message("ap-message","Amount exceeds the remaining balance.");return;}
          const id="PAY-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
          const payment={id,chargeId:charge.id,admissionNo:charge.admissionNo||charge.adm,adm:charge.adm||charge.admissionNo,month:charge.month||"",amount,date:document.getElementById("ap-date").value,mode:document.getElementById("ap-mode").value,reference:document.getElementById("ap-ref").value.trim(),receiptNo:"RCT-"+Date.now()};
          try{await store.put("payments",id,payment);message("ap-message","Payment recorded. Receipt number: "+payment.receiptNo);e.target.reset();await load();}
          catch(error){message("ap-message","Payment could not be saved: "+error.message);}
        });
        status.textContent="Connected. Fee collection is enabled; student records are read-only.";
        return;
      }
      if (role === "principal" || role === "vice_principal") {
        const [students,attendance,exams,homework,charges] = await Promise.all([
          store.list("students"),store.list("attendance"),store.list("exams"),store.list("homework"),store.list("charges")
        ]);
        summary.innerHTML=tile("Students",students.length)+tile("Attendance",attendance.length)+tile("Exam records",exams.length)+tile("Homework",homework.length)+tile("Fee invoices",charges.length);
        workspace.innerHTML='<h3>Student directory</h3>'+renderRows(students)+'<h3>Recent attendance</h3><ul>'+attendance.slice().sort((a,b)=>String(b.date||"").localeCompare(String(a.date||""))).slice(0,30).map(a=>'<li>'+escapeHtml(a.date)+' · '+escapeHtml(a.admissionNo||a.adm)+' · '+escapeHtml(a.status)+'</li>').join("")+'</ul><h3>Academic activity</h3><p>Homework: '+homework.length+' · Exam entries: '+exams.length+'</p>';
        status.textContent="Connected. Read-only school overview loaded.";
        return;
      }
      throw new Error("No dashboard is configured for this role. Contact the Director.");
    } catch(error) {
      status.textContent="Dashboard could not load: "+error.message;
    }
  }
  document.getElementById("role-refresh").addEventListener("click",load);
  document.getElementById("role-logout").addEventListener("click",()=>signOut());
  await load();
}
