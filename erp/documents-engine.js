const CATALOG = [
 {name:"Student Records",sub:{
  "Identity & Personal":["Aadhaar Card","Passport","Voter ID","Other Identity Proof","Student Photograph"],
  "Birth & Age":["Birth Certificate","Hospital Discharge Certificate","Vaccination Record","Age Proof"],
  "Admission":["Admission Form","Admission Confirmation","Previous School Admission Record","Parent Declaration"],
  "Previous Education":["Transfer Certificate","School Leaving Certificate","Previous Marksheet","Previous Report Card","Migration Certificate"],
  "Academic":["Unit Test Marksheet","Terminal Examination Marksheet","Annual Marksheet","Board Certificate","Report Card","Character Certificate","Bonafide Certificate"],
  "Category & Address":["Caste Certificate","EWS Certificate","Income Certificate","Domicile Certificate","Residence Proof","Ration Card"],
  "Medical & Consent":["Medical Fitness Certificate","Health Record","Blood Group Certificate","Medical Prescription","Trip Consent","Photography Consent","Emergency Consent"],
  "Scholarship & Activities":["Scholarship Document","Competition Certificate","Olympiad Certificate","Sports Certificate","Other"]
 }},
 {name:"Staff & Teacher Records",sub:{
  "Identity & Personal":["Aadhaar Card","PAN Card","Voter ID","Passport","Photograph","Address Proof","Date of Birth Proof"],
  "Education & Qualification":["Class 10 Certificate","Class 12 Certificate","Graduation Certificate","Postgraduate Certificate","B.Ed","D.El.Ed","CTET","STET","Other Qualification"],
  "Employment":["Appointment Letter","Joining Letter","Confirmation Letter","Employment Agreement","Job Description","Experience Certificate","Relieving Letter"],
  "HR & Service":["Employee Undertaking","Service Record","Leave Application","Medical Leave Certificate","Performance Appraisal","Warning Letter","Promotion Letter","Resignation Letter","Exit Clearance"],
  "Finance & Banking":["PAN Record","Bank Passbook","Cancelled Cheque","Salary Account Proof","Advance Approval"],
  "Training":["Training Certificate","Workshop Certificate","Professional Development Record","Other"]
 }},
 {name:"Parent & Guardian Records",sub:{
  "Identity":["Aadhaar Card","PAN Card","Voter ID","Passport","Photograph"],
  "Address & Relationship":["Address Proof","Relationship Proof","Family ID Proof","Guardian Authorization","Custody Order"],
  "Consent & Emergency":["Parent Consent","Emergency Contact Authorization","Medical Consent","Transport Consent","Other"],
  "Financial & Support":["Income Certificate","EWS Certificate","Scholarship Support Document","Other"]
 }},
 {name:"School Administration & Legal",sub:{
  "Registration & Affiliation":["School Registration","Society / Trust Registration","CBSE Affiliation","Recognition Certificate","NOC","Accreditation"],
  "Safety & Compliance":["Building Safety Certificate","Fire Safety Certificate","Sanitation Certificate","Drinking Water Certificate","Inspection Report","Compliance Return"],
  "Property & Agreements":["Land Ownership Record","Lease / Rent Agreement","Building Plan","MoU","Service Agreement","Vendor Agreement"],
  "Governance & Legal":["School Management Committee Minutes","Policy","Government Correspondence","Legal Notice","Court Order","Audit / Inspection Reply","Other"]
 }},
 {name:"Finance & Accounts",sub:{
  "Fee & Student Accounts":["Fee Receipt","Fee Concession Approval","Fee Refund Document","Outstanding Statement","Scholarship Payment Proof"],
  "Payroll":["Salary Register","Salary Slip","Advance Salary Record","Payroll Approval","Staff Payment Voucher"],
  "Banking & Tax":["Bank Statement","Bank Reconciliation","GST Invoice","GST Return","Income Tax Return","TDS Record"],
  "Accounts & Audit":["Cash Voucher","Payment Voucher","Purchase Bill","Expense Statement","Audit Report","Loan Document","Insurance Document","Donation Receipt","Other"]
 }},
 {name:"Transport",sub:{
  "Vehicle Compliance":["Registration Certificate","Insurance","Fitness Certificate","Pollution Certificate","Permit","Road Tax Receipt"],
  "Driver & Attendant":["Driving Licence","Identity Proof","Appointment Letter","Police Verification","Medical Fitness"],
  "Operations":["Vehicle Maintenance Record","Repair Bill","Fuel Bill","GPS Installation Record","Route Permit","Transport Fee Agreement","Parent Transport Consent","Accident / Incident Report","Other"]
 }},
 {name:"Academic Department",sub:{
  "Planning":["Academic Calendar","Syllabus","Curriculum","Lesson Plan","Teacher Diary","Timetable"],
  "Examinations":["Question Paper","Answer Sheet","Examination Schedule","Marks Register","Marksheet","Result Register","Practical Record","Board Examination Record"],
  "Learning & Assessment":["Assessment Record","Remedial Plan","Learning Resource","Academic Inspection Report","Student Project","Other"]
 }},
 {name:"HR & Employee Management",sub:{
  "Workforce":["Staff Allocation","Department Allocation","Duty Allocation","Job Description","Timetable Allocation"],
  "Attendance & Leave":["Attendance Correction","Leave Approval","Late Attendance Explanation","Medical Leave"],
  "Performance & Conduct":["Performance Review","Promotion / Transfer Order","Disciplinary Record","Internal Complaint","Training Record","Payroll Approval","Other"]
 }},
 {name:"Infrastructure & Assets",sub:{
  "Purchases":["Furniture Invoice","Computer / Laptop Invoice","Laboratory Equipment Invoice","Sports Equipment Invoice","Library Purchase Invoice","Electrical Equipment Invoice"],
  "Asset Proof":["Asset Warranty","AMC Agreement","Maintenance Contract","Repair Record","CCTV Record","Fire Equipment Record","Asset Transfer","Asset Disposal","Other"]
 }},
 {name:"Vendors & Suppliers",sub:{
  "Vendor KYC":["Vendor Registration","GST Certificate","PAN Card","Identity Proof","Bank Details","Business Registration"],
  "Purchase & Supply":["Quotation","Purchase Order","Delivery Challan","Invoice / Bill","Payment Proof","Warranty Document","Supply Agreement","Vendor Performance Report","Other"]
 }},
 {name:"Safety, Medical & Emergency",sub:{
  "Medical & First Aid":["Student Medical Record","Staff Medical Record","First Aid Inventory","Medical Consent","Hospital Tie-up Document","Insurance Claim"],
  "Safety & Incident":["Fire Drill Report","Safety Inspection","Accident Report","Incident Report","Emergency Evacuation Plan","Emergency Contact Register","Other"]
 }},
 {name:"Events, Activities & Communications",sub:{
  "Events & Activities":["Event Permission","Parent Consent","Competition Registration","Participation Certificate","Event Report","Event Photograph"],
  "Communication":["Circular","Notice","Meeting Minutes","Parent-Teacher Meeting Record","Newsletter","Invitation","Other"]
 }}
];
export const DOCUMENT_CATALOG = CATALOG;
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fileHash = async file => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))).map(b=>b.toString(16).padStart(2,"0")).join("");
const norm = v => String(v??"").trim().toLowerCase().replace(/\s+/g," ").replace(/[^a-z0-9]/g,"");
const idFor = () => "DOC-"+Date.now().toString(36).toUpperCase()+"-"+crypto.randomUUID().slice(0,8).toUpperCase();
function allTypes(category,custom){const base=CATALOG.find(x=>x.name===category)?.sub||{};const extras=custom.filter(x=>x.recordType==="documentCatalog"&&x.category===category);const out={...base};for(const x of extras){if(x.catalogKind==="subcategory"){out[x.subcategory]=out[x.subcategory]||[]}if(x.catalogKind==="documentType"){out[x.subcategory]=[...(out[x.subcategory]||[]),x.documentType]}}return out}
export async function renderCentralDocuments(ctx){
 const {content,user,profile,can,getRows,schoolFileRequest,db,ROOT,doc,setDoc,updateDoc,serverTimestamp,writeAuditLog}=ctx;
 const permitted=can("schoolDocuments","view");
 if(!permitted){content.innerHTML='<div class="notice">You do not have permission to view Central Documents. Ask the Director to configure access.</div>';return}
 let records=[],legacy=[],catalog=[],students=[],staff=[],selected=null,filterCategory="",filterStatus="",search="";
 const canManage=can("schoolDocuments","add")||can("schoolDocuments","edit");
 const load=async()=>{const results=await Promise.all([
  getRows("schoolDocuments",5000).catch(()=>[]),
  getRows("studentDocuments",3000).catch(()=>[]),
  getRows("students",5000).catch(()=>[]),
  getRows("staff",2000).catch(()=>[])
 ]);records=results[0].filter(x=>x.recordType!=="documentCatalog");catalog=results[0].filter(x=>x.recordType==="documentCatalog");legacy=results[1];students=results[2];staff=results[3]};
 const masterFor=(category,id)=>{const key=String(id||"").trim();if(category==="Student Records")return students.find(x=>[x.admissionNo,x.id,x.studentId].some(v=>String(v||"").trim()===key));if(category==="Staff & Teacher Records"||category==="HR & Employee Management")return staff.find(x=>[x.staffId,x.employeeId,x.id].some(v=>String(v||"").trim()===key));if(category==="Parent & Guardian Records")return students.find(x=>String(x.familyId||"").trim()===key);return null};
 const masterCollections={
  "School Administration & Legal":["schoolSettings"],
  "Finance & Accounts":["payments","charges","expenses","cashbook","vendorBills","schoolOtherIncome"],
  "Transport":["vehicles","transportRoutes","transportStaff","vehicleMaintenance"],
  "Academic Department":["examMarks","examPlans","homework","classwork","assignments","schoolEvents"],
  "Infrastructure & Assets":["schoolAssets"],
  "Vendors & Suppliers":["vendors"],
  "Safety, Medical & Emergency":["studentHealth","schoolInspections"],
  "Events, Activities & Communications":["schoolEvents","notices","parentMeetings"]
 };
 const lookupCentralMaster=async(category,id)=>{const key=String(id||"").trim();if(!key)return null;for(const collectionName of masterCollections[category]||[]){try{const snap=await ctx.getDoc(ctx.doc(db,ROOT,collectionName,"records",key));if(snap.exists())return {id:snap.id,_collection:collectionName,...snap.data()}}catch{}}return null};
 const render=()=>{
  const filtered=records.filter(r=>(!filterCategory||r.category===filterCategory)&&(!filterStatus||(filterStatus==="Conflict Review"?r.conflictStatus==="Conflict Review":r.verificationStatus===filterStatus))&&(!search||[r.holderName,r.masterRecordId,r.documentNumber,r.documentType,r.category,r.subcategory].some(v=>String(v||"").toLowerCase().includes(search))));
  const counts={all:records.length,pending:records.filter(x=>x.verificationStatus==="Pending").length,verified:records.filter(x=>x.verificationStatus==="Verified").length,conflict:records.filter(x=>x.conflictStatus==="Conflict Review").length,expired:records.filter(x=>x.status==="Expired"||(x.expiryDate&&x.expiryDate<new Date().toISOString().slice(0,10))).length};
  content.innerHTML='<div class="module-head"><div><p>Central document repository · master-linked records · private file attachments · conflict review</p></div><div class="form-actions">'+(can("schoolDocuments","add")?'<button class="primary" id="cdAdd">＋ Add document record</button>':'')+(can("schoolDocuments","edit")?'<button class="action" id="cdCatalog">Manage categories</button>':'')+'<button class="action" id="cdExport">Export CSV</button><button class="action" id="cdPrint">Print register</button><button class="action" id="cdRefresh">Refresh</button></div></div>'+
  '<div class="stats">'+[['Total records',counts.all,'▤'],['Pending verification',counts.pending,'◷'],['Verified',counts.verified,'✓'],['Conflict review',counts.conflict,'⚠'],['Expired / renewal due',counts.expired,'!']].map(x=>'<div class="stat"><span class="symbol">'+x[2]+'</span><span class="label">'+x[0]+'</span><strong>'+x[1]+'</strong></div>').join("")+'</div>'+
  '<section class="panel"><h3>Search central records</h3><div class="form-grid"><div class="field"><label>Main category</label><select id="cdCategory"><option value="">All categories</option>'+CATALOG.map(x=>'<option '+(filterCategory===x.name?'selected':'')+'>'+esc(x.name)+'</option>').join("")+catalog.filter(x=>x.catalogKind==="category").map(x=>'<option>'+esc(x.category)+'</option>').join("")+'</select></div><div class="field"><label>Verification status</label><select id="cdStatus"><option value="">All statuses</option>'+["Pending","Verified","Rejected","Not applicable","Conflict Review"].map(x=>'<option '+(filterStatus===x?'selected':'')+'>'+x+'</option>').join("")+'</select></div><div class="field"><label>Search by name, master ID, document number or type</label><input id="cdSearch" value="'+esc(search)+'" placeholder="Search records…"></div></div></section>'+
  '<section class="panel"><h3>Master document register</h3><p class="sub">New records are stored centrally in schoolDataFresh2027 / schoolDocuments. Existing student document records remain visible in their original collection and are not migrated.</p><div id="cdTable">'+(filtered.length?'<div class="table-wrap"><table><thead><tr><th>Holder</th><th>Category / type</th><th>Master ID</th><th>Document number</th><th>Attachments</th><th>Verification</th><th>Conflict</th><th>Actions</th></tr></thead><tbody>'+filtered.map(r=>'<tr><td>'+esc(r.holderName||"—")+'</td><td>'+esc(r.category||"")+'<br><small>'+esc(r.subcategory||"")+' · '+esc(r.documentType||"")+'</small></td><td>'+esc(r.masterRecordId||"—")+'</td><td>'+esc(r.documentNumber||"—")+'</td><td>'+((r.attachments||[]).length)+' file(s)</td><td>'+esc(r.verificationStatus||"Pending")+'</td><td>'+esc(r.conflictStatus||"Clear")+'</td><td><button class="action" data-view="'+esc(r.id)+'">View</button> '+(can("schoolDocuments","edit")?'<button class="action" data-editdoc="'+esc(r.id)+'">Edit</button>':'')+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty">No central document records match this search.</div>')+'</div></section>'+
  (legacy.length?'<section class="panel"><h3>Existing student document records (legacy register)</h3><p class="sub">Read-only compatibility view. These records remain untouched in their original collection.</p><div class="table-wrap"><table><thead><tr><th>Admission no.</th><th>Student</th><th>Document</th><th>Reference</th><th>Status</th></tr></thead><tbody>'+legacy.map(x=>'<tr><td>'+esc(x.admissionNo||"")+'</td><td>'+esc(x.studentName||"")+'</td><td>'+esc(x.documentType||"")+'</td><td>'+esc(x.documentReference||"")+'</td><td>'+esc(x.verificationStatus||"")+'</td></tr>').join("")+'</tbody></table></div></section>':'');
  if(content.querySelector("#cdAdd"))content.querySelector("#cdAdd").onclick=()=>editor();
  if(content.querySelector("#cdCatalog"))content.querySelector("#cdCatalog").onclick=()=>catalogEditor();
  content.querySelector("#cdRefresh").onclick=async()=>{await load();render()};
  content.querySelector("#cdCategory").onchange=e=>{filterCategory=e.target.value;render()};
  content.querySelector("#cdStatus").onchange=e=>{filterStatus=e.target.value;render()};
  content.querySelector("#cdSearch").oninput=e=>{search=e.target.value.toLowerCase();const pos=e.target.selectionStart;render();const el=content.querySelector("#cdSearch");el.focus();el.setSelectionRange(pos,pos)};
  content.querySelector("#cdExport").onclick=()=>exportCsv(filtered);
  content.querySelector("#cdPrint").onclick=()=>printRows(filtered);
  content.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>detail(records.find(x=>x.id===b.dataset.view)));
  content.querySelectorAll("[data-editdoc]").forEach(b=>b.onclick=()=>editor(records.find(x=>x.id===b.dataset.editdoc)));
 };
 const exportCsv=rows=>{const keys=["id","category","subcategory","documentType","masterRecordId","holderName","documentNumber","issueDate","expiryDate","receivedDate","verificationStatus","conflictStatus","status"];const q=v=>'"'+String(v??"").replace(/"/g,'""')+'"';const csv=[keys.map(q).join(","),...rows.map(r=>keys.map(k=>q(r[k])).join(","))].join("\r\n");const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));a.download="central-document-register.csv";a.click();URL.revokeObjectURL(a.href)};
 const printRows=rows=>{const w=window.open("","_blank");if(!w){alert("Allow pop-ups to print.");return}w.document.write('<html><head><title>Central Document Register</title><style>body{font:13px Arial;padding:24px}table{width:100%;border-collapse:collapse}td,th{border:1px solid #ccd3df;padding:7px;text-align:left}th{background:#f0f3f8}</style></head><body><h2>M.J. International School – Central Document Register</h2><table><thead><tr><th>Holder</th><th>Category</th><th>Document</th><th>Number</th><th>Master ID</th><th>Status</th></tr></thead><tbody>'+rows.map(r=>'<tr><td>'+esc(r.holderName)+'</td><td>'+esc(r.category)+'</td><td>'+esc(r.documentType)+'</td><td>'+esc(r.documentNumber)+'</td><td>'+esc(r.masterRecordId)+'</td><td>'+esc(r.verificationStatus)+'</td></tr>').join("")+'</tbody></table></body></html>');w.document.close();w.focus();w.print()};
 const detail=r=>{if(!r)return;const host=content.querySelector("#cdTable");host.innerHTML='<div class="notice"><b>'+esc(r.holderName)+'</b> · '+esc(r.documentType)+' · '+esc(r.documentNumber)+'<br>Master ID: '+esc(r.masterRecordId)+' · '+esc(r.verificationStatus)+' · '+esc(r.conflictStatus||"Clear")+'<br>'+esc(r.remarks||"")+'<div class="form-actions">'+(r.attachments||[]).map((f,i)=>'<button class="action" data-download="'+i+'">Preview / download '+(i+1)+'</button>').join("")+'</div><div class="form-actions">'+(can("schoolDocuments","edit")&&r.status!=="Archived"?(r.conflictStatus==="Conflict Review"?'<button class="primary" id="cdResolve">Resolve conflict</button>':'<button class="primary" id="cdVerify">Mark verified</button>')+'<button class="action" id="cdReject">Reject</button><button class="action" id="cdArchive">Archive</button>':'')+'<button class="action" id="cdBack">Back to register</button></div><p id="cdDetailMessage"></p></div>';
  host.querySelector("#cdBack").onclick=render;
  host.querySelectorAll("[data-download]").forEach(b=>b.onclick=async()=>{const f=(r.attachments||[])[Number(b.dataset.download)];try{const out=await schoolFileRequest("download",f.path);if(!out.signedUrl)throw Error("No signed download link was returned.");window.open(out.signedUrl,"_blank","noopener")}catch(e){host.querySelector("#cdDetailMessage").textContent=e.message}});
  const patch=async(status)=>{try{await updateDoc(doc(db,ROOT,"schoolDocuments","records",r.id),{verificationStatus:status,verifiedByUid:status==="Verified"?user.uid:"",verifiedByName:status==="Verified"?(profile?.displayName||profile?.name||""):"",verifiedAt:status==="Verified"?serverTimestamp():null,updatedAt:serverTimestamp(),version:Number(r.version||1)+1});await load();render()}catch(e){alert("Could not update document: "+e.message)}};
  if(host.querySelector("#cdResolve"))host.querySelector("#cdResolve").onclick=async()=>{const reason=prompt("Describe how this duplicate/conflict was checked and resolved:");if(!reason||!reason.trim())return;try{await updateDoc(doc(db,ROOT,"schoolDocuments","records",r.id),{conflictStatus:"Resolved",conflictResolution:reason.trim(),conflictResolvedByUid:user.uid,conflictResolvedAt:serverTimestamp(),updatedAt:serverTimestamp(),version:Number(r.version||1)+1});await load();detail(records.find(x=>x.id===r.id))}catch(e){alert("Could not resolve conflict: "+e.message)}};
  if(host.querySelector("#cdVerify"))host.querySelector("#cdVerify").onclick=()=>patch("Verified");
  if(host.querySelector("#cdReject"))host.querySelector("#cdReject").onclick=()=>patch("Rejected");
  if(host.querySelector("#cdArchive"))host.querySelector("#cdArchive").onclick=async()=>{if(!confirm("Archive this record? Attachments and history will be retained."))return;try{await updateDoc(doc(db,ROOT,"schoolDocuments","records",r.id),{status:"Archived",archivedAt:serverTimestamp(),archivedByUid:user.uid,updatedAt:serverTimestamp(),version:Number(r.version||1)+1});await load();render()}catch(e){alert(e.message)}};
 };
 const editor=async(old=null)=>{
  if(!can("schoolDocuments",old?"edit":"add")){alert("No permission to add or edit central document records.");return}
  const id=old?.id||idFor(),existingFiles=old?.attachments||[];
  content.querySelector("#cdTable").innerHTML='<form id="cdForm" class="form-panel"><h3>'+(old?"Edit":"Add")+' central document record</h3><div class="form-grid">'+
  '<div class="field"><label>Main category</label><select name="category" required>'+CATALOG.map(x=>'<option '+(old?.category===x.name?'selected':'')+'>'+esc(x.name)+'</option>').join("")+catalog.filter(x=>x.catalogKind==="category").map(x=>'<option '+(old?.category===x.category?'selected':'')+'>'+esc(x.category)+'</option>').join("")+'</select></div>'+
  '<div class="field"><label>Subcategory</label><select name="subcategory" required></select></div><div class="field"><label>Document type</label><select name="documentType" required></select></div>'+
  '<div class="field"><label>Master record ID (Admission No. / Staff ID / other unique ID)</label><input name="masterRecordId" required value="'+esc(old?.masterRecordId||"")+'" placeholder="Enter unique master ID"></div>'+
  '<div class="field"><label>Holder name</label><input name="holderName" required value="'+esc(old?.holderName||"")+'" placeholder="Auto-fetch for student / staff"></div>'+
  '<div class="field"><label>Class / department</label><input name="classDepartment" value="'+esc(old?.classDepartment||"")+'"></div>'+
  '<div class="field"><label>Document number / reference</label><input name="documentNumber" value="'+esc(old?.documentNumber||"")+'"></div>'+
  '<div class="field"><label>Issue date</label><input type="date" name="issueDate" value="'+esc(old?.issueDate||"")+'"></div>'+
  '<div class="field"><label>Expiry / renewal date</label><input type="date" name="expiryDate" value="'+esc(old?.expiryDate||"")+'"></div>'+
  '<div class="field"><label>Received / uploaded date</label><input type="date" name="receivedDate" value="'+esc(old?.receivedDate||new Date().toISOString().slice(0,10))+'"></div>'+
  '<div class="field"><label>Verification status</label><select name="verificationStatus">'+["Pending","Verified","Rejected","Not applicable"].map(x=>'<option '+((old?.verificationStatus||"Pending")===x?'selected':'')+'>'+x+'</option>').join("")+'</select></div>'+
  '<div class="field"><label>Responsible person</label><input name="responsiblePerson" value="'+esc(old?.responsiblePerson||"")+'"></div>'+
  '<div class="field"><label>Reminder date</label><input type="date" name="reminderDate" value="'+esc(old?.reminderDate||"")+'"></div>'+
  '<div class="field"><label>Remarks</label><textarea name="remarks">'+esc(old?.remarks||"")+'</textarea></div>'+
  '<div class="field" style="grid-column:1/-1"><label>Attach document photos / PDF (multiple files, up to 5 MB each)</label><input name="files" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple><small>Use camera or gallery on mobile. Existing files are retained when editing.</small><div id="cdExistingFiles">'+existingFiles.map(f=>'<p>📎 '+esc(f.fileName)+' ('+Math.ceil((f.size||0)/1024)+' KB)</p>').join("")+'</div></div></div>'+
  '<div class="form-actions"><button class="primary" type="submit">'+(old?"Save changes":"Save document record")+'</button><button class="action" type="button" id="cdCancel">Cancel</button></div><p id="cdFormMessage"></p></form>';
  const form=content.querySelector("#cdForm"),cat=form.elements.category,sub=form.elements.subcategory,type=form.elements.documentType,master=form.elements.masterRecordId,holder=form.elements.holderName,cls=form.elements.classDepartment;
  const syncLists=()=>{const map=allTypes(cat.value,catalog),subs=Object.keys(map);sub.innerHTML=subs.map(x=>'<option>'+esc(x)+'</option>').join("");if(old?.subcategory&&subs.includes(old.subcategory))sub.value=old.subcategory;syncTypes()};
  const syncTypes=()=>{const vals=allTypes(cat.value,catalog)[sub.value]||["Other"];type.innerHTML=[...new Set(vals)].map(x=>'<option>'+esc(x)+'</option>').join("");if(old?.documentType&&vals.includes(old.documentType))type.value=old.documentType};
  cat.onchange=()=>{syncLists();syncMaster()};sub.onchange=syncTypes;master.onchange=syncMaster;
  let masterLookupSequence=0;
  async function syncMaster(){const sequence=++masterLookupSequence;let found=masterFor(cat.value,master.value);if(!found)found=await lookupCentralMaster(cat.value,master.value);if(sequence!==masterLookupSequence||!found)return;holder.value=cat.value==="Parent & Guardian Records"?(found.fatherName||found.parentName||found.guardianName||found.motherName||holder.value):(found.studentName||found.displayName||found.name||found.staffName||found.supplierName||found.assetName||found.vehicleNumber||found.registrationNumber||found.routeName||found.title||holder.value);cls.value=[found.className,found.section,found.department,found.designation,found.category].filter(Boolean).join(" / ")}
  syncLists();syncMaster();
  form.querySelector("#cdCancel").onclick=render;
  form.onsubmit=async e=>{e.preventDefault();const msg=form.querySelector("#cdFormMessage"),btn=form.querySelector("button[type=submit]");btn.disabled=true;btn.textContent="Saving…";
   try{
    const data=Object.fromEntries(new FormData(form));delete data.files;
    let found=masterFor(data.category,data.masterRecordId);if(!found)found=await lookupCentralMaster(data.category,data.masterRecordId);
    if(["Student Records","Staff & Teacher Records","HR & Employee Management","Parent & Guardian Records",...Object.keys(masterCollections)].includes(data.category)&&!found)throw Error("Master record ID was not found. Enter the exact ID from the relevant central department master record.");
    if(found){const parentLink=data.category==="Parent & Guardian Records",studentLink=data.category==="Student Records",staffLink=["Staff & Teacher Records","HR & Employee Management"].includes(data.category),masterCollection=found._collection||(studentLink||parentLink?"students":staffLink?"staff":"");data.holderName=parentLink?(found.fatherName||found.parentName||found.guardianName||found.motherName||data.holderName):(found.studentName||found.displayName||found.name||found.staffName||found.supplierName||found.assetName||found.vehicleNumber||found.registrationNumber||found.routeName||found.title||data.holderName);if(masterCollection)data.masterRecordPath=masterCollection+"/records/"+found.id;data.masterRecordId=parentLink?String(found.familyId||data.masterRecordId):studentLink?String(found.admissionNo||found.id):staffLink?String(found.staffId||found.employeeId||found.id):String(data.masterRecordId||found.id);data.classDepartment=[found.className,found.section,found.department,found.designation,found.category].filter(Boolean).join(" / ")}
    const fileList=[...form.elements.files.files];if(fileList.length+existingFiles.length>10)throw Error("Maximum 10 attachments per document record.");
    for(const file of fileList){if(file.size>5*1024*1024)throw Error(file.name+" exceeds 5 MB.");if(!["image/jpeg","image/png","image/webp","application/pdf"].includes(file.type))throw Error("Only JPG, PNG, WEBP and PDF files are supported by the current private upload gateway.");}
    const hashes=await Promise.all(fileList.map(fileHash));
    const dupe=records.filter(r=>r.id!==id&&((!!data.documentNumber&&norm(r.documentNumber)===norm(data.documentNumber)&&norm(r.documentType)===norm(data.documentType))||(r.attachments||[]).some(a=>a.sha256&&hashes.includes(a.sha256))));
    const legacyDupe=legacy.filter(r=>!!data.documentNumber&&norm(r.documentReference)===norm(data.documentNumber)&&norm(r.documentType)===norm(data.documentType));
    const attachments=[...existingFiles];
    for(let i=0;i<fileList.length;i++){const file=fileList[i],path="school-documents/"+id+"/"+crypto.randomUUID()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const result=await schoolFileRequest("upload",path,file);attachments.push({path,bucket:"school-private-files",fileName:file.name,contentType:file.type,size:file.size,sha256:hashes[i],uploadedAt:new Date().toISOString(),uploadedByUid:user.uid,uploadReference:result?.path||result?.id||null})}
    const now={createdAt:old?.createdAt||serverTimestamp(),createdByUid:old?.createdByUid||user.uid,updatedAt:serverTimestamp(),updatedByUid:user.uid,version:Number(old?.version||0)+1};
    const history=[...(old?.history||[])];if(old)history.push({version:old.version||1,updatedAt:new Date().toISOString(),updatedByUid:user.uid,previousAttachments:existingFiles,previousVerificationStatus:old.verificationStatus||"Pending",previousDocumentNumber:old.documentNumber||""});
    const record={...data,id,recordType:"centralDocument",attachments,history,...now,verificationStatus:dupe.length?"Pending":(data.verificationStatus||"Pending"),conflictStatus:(dupe.length||legacyDupe.length)?"Conflict Review":"Clear",conflictWith:[...dupe.map(x=>x.id),...legacyDupe.map(x=>"legacy:"+x.id)],conflictReason:(dupe.length||legacyDupe.length)?"Matching document number/type, legacy document reference or identical file content found":"",status:data.expiryDate&&data.expiryDate<new Date().toISOString().slice(0,10)?"Expired":"Active"};
    if(!record.documentNumber)record.documentNumber="";
    await setDoc(doc(db,ROOT,"schoolDocuments","records",id),record,{merge:true});

    await load();render();alert(dupe.length?"Saved to Conflict Review. A possible duplicate document number requires review; no existing record was overwritten.":"Document record saved to the central master register.");
   }catch(err){msg.textContent="Save failed: "+err.message;btn.disabled=false;btn.textContent=old?"Save changes":"Save document record"}
  };
 };
 const catalogEditor=()=>{
  if(!can("schoolDocuments","edit")){alert("Only users with category-configuration permission can manage document categories.");return}
  content.querySelector("#cdTable").innerHTML='<div class="form-panel"><h3>Manage document categories and types</h3><p class="sub">Built-in categories are retained. Add custom categories, subcategories and document types without changing code.</p><form id="cdCatalogForm"><div class="form-grid"><div class="field"><label>Action</label><select name="kind"><option value="category">Add main category</option><option value="subcategory">Add subcategory</option><option value="documentType">Add document type</option></select></div><div class="field"><label>Existing / parent category</label><select name="category"><option value="">Select</option>'+[...CATALOG.map(x=>x.name),...catalog.filter(x=>x.catalogKind==="category").map(x=>x.category)].map(x=>'<option>'+esc(x)+'</option>').join("")+'</select></div><div class="field"><label>Subcategory (for document type)</label><input name="subcategory"></div><div class="field"><label>New category / subcategory / document type</label><input name="value" required></div></div><div class="form-actions"><button class="primary">Save configuration</button><button class="action" type="button" id="cdCatalogBack">Back</button></div><p id="cdCatalogMessage"></p></form></div>';
  content.querySelector("#cdCatalogBack").onclick=render;
  content.querySelector("#cdCatalogForm").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));const id="CAT-"+norm(d.kind+"-"+d.category+"-"+d.subcategory+"-"+d.value);const row={id,recordType:"documentCatalog",catalogKind:d.kind,category:d.kind==="category"?d.value:d.category,subcategory:d.subcategory||"",documentType:d.kind==="documentType"?d.value:"",label:d.value,createdAt:serverTimestamp(),createdByUid:user.uid};try{await setDoc(doc(db,ROOT,"schoolDocuments","records",id),row,{merge:true});await load();catalogEditor();content.querySelector("#cdCatalogMessage").textContent="Configuration saved."}catch(err){content.querySelector("#cdCatalogMessage").textContent=err.message}}
 };
 await load();render();
}
