import {initializeApp} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {getAuth,onAuthStateChanged,signInWithEmailAndPassword,signOut} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {getFirestore,doc,getDoc,collection,query,where,getDocs,limit} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import {firebaseConfig} from "../../firebase-config.js";
const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app),ROOT="schoolDataFresh2027",host=document.querySelector("#parentApp"),msg=document.querySelector("#message");
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const dateText=v=>{const s=String(v??"");if(/^\d{4}-\d{2}-\d{2}/.test(s))return s.slice(8,10)+"/"+s.slice(5,7)+"/"+s.slice(0,4);return s};
document.querySelector("#parentLogin").onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{const id=String(f.get("parentId")||"").trim().toLowerCase();if(!id||!/^[a-z0-9._-]+$/.test(id))throw Error("Enter a valid Parent ID.");await signInWithEmailAndPassword(auth,"parent."+id+"@parents.mj-school.local",f.get("password"))}catch(err){msg.textContent="Sign in failed. Check your Parent ID and password or contact the school office."}};
async function rows(name,filters){const q=query(collection(db,ROOT,name,"records"),...filters.map(([field,value,op])=>where(field,op||"==",value)),limit(150));const snap=await getDocs(q);return snap.docs.map(d=>({id:d.id,...d.data()}))}
function table(items,cols,empty){return '<div class="table-wrap"><table><thead><tr>'+cols.map(c=>'<th>'+c[0]+'</th>').join("")+'</tr></thead><tbody>'+(items.length?items.map(x=>'<tr>'+cols.map(c=>'<td>'+esc(c[1](x))+'</td>').join("")+'</tr>').join(""):'<tr><td colspan="'+cols.length+'">'+empty+'</td></tr>')+'</tbody></table></div>'}
async function dashboard(u){
 const p=await getDoc(doc(db,"users",u.uid));
 if(!p.exists()||p.data().active!==true||p.data().role!=="parent")throw new Error("This account is not an active parent account. Ask the school office to verify it.");
 const profile=p.data(),admissions=[...new Set((Array.isArray(profile.admissionNos)?profile.admissionNos:[profile.admissionNo]).map(x=>String(x||"").trim()).filter(Boolean))];
 if(!admissions.length)throw new Error("No students are linked to this parent account. Ask the school office to verify the account linkage.");
 const childProfiles=Array.isArray(profile.children)?profile.children:[];
 const children=admissions.map((adm,index)=>{
  const child=childProfiles.find(x=>String(x.admissionNo||"").trim()===adm)||{};
  const studentDoc=Array.isArray(profile.studentDocs)?String(profile.studentDocs[index]||""):"";
  return {admissionNo:adm,studentId:child.studentId||(Array.isArray(profile.studentIds)?profile.studentIds[index]:"")||studentDoc.split("/").pop(),name:child.studentName||child.name||profile.studentName||profile.childName||adm,className:child.className||child.officeClassAllotted||profile.className||"",section:child.section||child.officeSectionAllotted||profile.section||"A"};
 });
 host.innerHTML='<header style="display:flex;justify-content:space-between;align-items:center"><div><span class="eyebrow">PARENT PORTAL</span><h1>Welcome, '+esc(profile.displayName||profile.name||"Parent")+'</h1><p class="sub">'+children.map(c=>esc(c.name)+" ("+esc(c.admissionNo)+")").join(" · ")+'</p></div><button id="parentLogout" class="action">Sign out</button></header><div id="parentData" class="grid"><div class="panel">Loading school information…</div></div>';
 document.querySelector("#parentLogout").onclick=()=>signOut(auth);
 const specs=[
  ["Attendance","attendance",[[ "Date",x=>dateText(x.date||x.dateISO||"")],["Status",x=>x.status||""]],adm=>[["admissionNo",adm]]],
  ["Fee ledger","charges",[["Date",x=>dateText(x.date||x.dateISO||"")],["Description",x=>x.description||x.chargeType||""],["Amount",x=>"₹"+Number(x.amount||0).toLocaleString("en-IN")],["Status",x=>x.status||""]],adm=>[["admissionNo",adm]]],
  ["Payments & receipts","payments",[["Date",x=>dateText(x.date||x.dateISO||"")],["Receipt",x=>x.receiptNo||x.id],["Amount",x=>"₹"+Number(x.amount||0).toLocaleString("en-IN")],["Mode",x=>x.paymentMode||""]],adm=>[["admissionNo",adm]]],
  ["Published results","examMarks",[["Exam",x=>x.examName||x.exam||""],["Subject",x=>x.subject||""],["Marks",x=>x.totalObtained??x.obtainedMarks??""]],adm=>[["admissionNo",adm],["resultStatus","Published"]]]
 ];
 const noticeMap=new Map(),noticeErrors=[];
 const loadNoticeQuery=async filters=>{try{const items=await rows("notices",filters);items.forEach(item=>noticeMap.set(item.id,item))}catch(error){noticeErrors.push(error)}};
 await loadNoticeQuery([["audience","All"],["status","Published"]]);
 const childClasses=[...new Set(children.map(child=>child.className).filter(Boolean))];
 const studentIds=[...new Set(children.map(child=>child.studentId).filter(Boolean))];
 if(childClasses.length)await loadNoticeQuery([["audience","Class"],["className",childClasses,"in"],["status","Published"]]);
 if(studentIds.length)await loadNoticeQuery([["audience","Student"],["studentId",studentIds,"in"],["status","Published"]]);
 const notices=[...noticeMap.values()].sort((a,b)=>String(b.date||b.createdAtLocal||"").localeCompare(String(a.date||a.createdAtLocal||"")));
 const sections=[];
 for(const child of children){
  const blocks=await Promise.all(specs.map(async spec=>{try{return [spec[0],await rows(spec[1],spec[3](child.admissionNo)),spec[2]]}catch(err){return [spec[0],{error:err.message},spec[2]]}}));
  let homework=[];try{homework=await rows("homework",[["className",child.className],["section",child.section],["status","Published"]])}catch{}
  sections.push('<section class="panel"><h2>'+esc(child.name)+' — '+esc(child.className)+' '+esc(child.section)+'</h2>'+blocks.map(([label,records,cols])=>'<h3>'+label+'</h3>'+(Array.isArray(records)?table(records,cols,"No records released or recorded yet."):'<p class="sub">Not available: '+esc(records.error)+'</p>')).join("")+'<h3>Homework</h3>'+table(homework,[["Date",x=>dateText(x.date||x.dateISO||"")],["Subject",x=>x.subject||""],["Work",x=>x.title||x.description||""]],"No homework published.")+'</section>');
 }
 const noticeSection='<section class="panel"><h2>School notices</h2>'+(noticeErrors.length&&!notices.length?'<p class="sub">Notices are unavailable or not enabled for this parent account. Contact the school office if you need access.</p>':table(notices,[["Date",x=>dateText(x.date||x.dateISO||x.createdAtLocal||"")],["Title",x=>x.title||""],["Category",x=>x.category||x.noticeType||""],["Message",x=>x.message||""]],"No notices published for your linked children."))+'</section>';
 document.querySelector("#parentData").innerHTML=noticeSection+sections.join("");
}
if("serviceWorker" in navigator)navigator.serviceWorker.register("../sw.js").catch(()=>{});
onAuthStateChanged(auth,async u=>{if(!u)return;try{await dashboard(u)}catch(err){msg.textContent=err.message;await signOut(auth)}});
