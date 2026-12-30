import { createRemoteJWKSet, importPKCS8, SignJWT, jwtVerify } from "npm:jose@5";

const PROJECT_ID = "mj-international-sch";
const DIRECTOR_UID = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const ROOT = "schoolDataFresh2027";
const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"));
const ORIGINS = new Set(["https://www.mjinterschool.co.in", "https://mjinterschool.co.in", "https://mj-international-school.github.io"]);
const headers = (origin: string) => ({
  "Access-Control-Allow-Origin": ORIGINS.has(origin) ? origin : "https://www.mjinterschool.co.in",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
  "Content-Type": "application/json",
});
const reply = (status: number, body: unknown, origin = "") => new Response(JSON.stringify(body), { status, headers: headers(origin) });
const enc = (s: string) => encodeURIComponent(s);
const value = (v: any): any => {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("mapValue" in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k,x]) => [k,value(x)]));
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(value);
  return null;
};
const fields = (d: any) => Object.fromEntries(Object.entries(d?.fields || {}).map(([k,v]) => [k,value(v)]));
const fv = (v: any): any => {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k,x]) => [k,fv(x)])) } };
};
const ff = (o: any) => Object.fromEntries(Object.entries(o).map(([k,v]) => [k,fv(v)]));
async function accessToken() {
  const raw = Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON");
  if (!raw) throw new Error("Missing Firebase service account secret");
  const sa = JSON.parse(raw);
  if (!sa.client_email || !sa.private_key) throw new Error("Invalid Firebase service account secret");
  const key = await importPKCS8(sa.private_key, "RS256");
  const now = Math.floor(Date.now()/1000);
  const jwt = await new SignJWT({ scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit" })
    .setProtectedHeader({ alg: "RS256", typ: "JWT" }).setIssuer(sa.client_email).setSubject(sa.client_email)
    .setAudience("https://oauth2.googleapis.com/token").setIssuedAt(now).setExpirationTime(now+3600).sign(key);
  const res = await fetch("https://oauth2.googleapis.com/token", { method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:jwt}) });
  if (!res.ok) throw new Error("Service account OAuth failed; check Identity Toolkit Admin and Firestore permissions");
  return String((await res.json()).access_token);
}
async function firestore(path: string, token: string) {
  const res = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`, {headers:{Authorization:`Bearer ${token}`}});
  if (res.status===404) return null;
  if (!res.ok) throw new Error("Firestore read failed");
  return await res.json();
}
async function findRecord(collection: string, field: string, search: string, token: string) {
  const parent = `projects/${PROJECT_ID}/databases/(default)/documents/${ROOT}/${collection}`;
  const res = await fetch(`https://firestore.googleapis.com/v1/${parent}:runQuery`, {method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({structuredQuery:{from:[{collectionId:"records"}],where:{fieldFilter:{field:{fieldPath:field},op:"EQUAL",value:{stringValue:search}}},limit:2}})});
  if (!res.ok) throw new Error("Could not verify linked school record");
  const rows=await res.json(); return Array.isArray(rows)?rows.filter((x:any)=>x.document).map((x:any)=>({name:x.document.name,data:fields(x.document)})):[];
}
async function identity(path: string, token: string, body: any) {
  const key=Deno.env.get("FIREBASE_WEB_API_KEY");
  if (!key) throw new Error("Missing FIREBASE_WEB_API_KEY secret");
  const res=await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/${path}?key=${enc(key)}`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify(body)});
  const data=await res.json();
  if(!res.ok) { const code=String(data.error?.message||"UNKNOWN"); const safeCode=code.replace(/[^A-Z0-9_./ -]/gi,"").slice(0,120); const raw=Deno.env.get("FIREBASE_SERVICE_ACCOUNT_JSON")||"{}"; let serviceEmail="unavailable"; try { serviceEmail=String(JSON.parse(raw).client_email||"unavailable"); } catch {} throw new Error(code==="EMAIL_EXISTS"?"This login ID already exists":`Firebase Authentication failed (${res.status}): ${safeCode}; service account: ${serviceEmail}`); }
  return data;
}
function normalize(kind: string, id: string) {
  const allowed=["staff","student","parent"];
  if(!allowed.includes(kind)) throw new Error("Invalid account type");
  const v=id.trim().toLowerCase();
  if(!/^[a-z0-9._-]{2,64}$/.test(v)) throw new Error("ID must contain 2–64 letters, numbers, dots, underscores or hyphens");
  const domain=kind==="staff"?"staff.mj-school.local":kind==="student"?"students.mj-school.local":"parents.mj-school.local";
  return {id:v,email:`${kind}.${v}@${domain}`,registry:`${kind}-${v}`};
}
async function commit(token: string, writes: any[]) {
  const res=await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents:commit`,{method:"POST",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({writes})});
  if(!res.ok) { const data=await res.json().catch(()=>({})); const status=Number(res.status); const code=String(data.error?.status||"UNKNOWN").replace(/[^A-Z0-9_]/gi,"").slice(0,80); const message=String(data.error?.message||"No detail returned").replace(/[\r\n]+/g," ").slice(0,240); throw new Error(`Firestore account save failed (${status}) ${code}: ${message}`); }
  return await res.json();
}
async function deleteDocument(path: string, token: string) {
  const res=await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`,{method:"DELETE",headers:{Authorization:`Bearer ${token}`}});
  if(!res.ok && res.status!==404) {
    const detail=(await res.text()).slice(0,500);
    throw new Error(`Firestore delete failed (${res.status}) for ${path}: ${detail}`);
  }
}
Deno.serve(async (req) => {
  const origin=req.headers.get("Origin")||"";
  if(origin&&!ORIGINS.has(origin)) return new Response("Origin not allowed",{status:403});
  if(req.method==="OPTIONS") return new Response("ok",{headers:headers(origin)});
  if(req.method!=="POST") return reply(405,{error:"POST required"},origin);
  let createdUid="";
  try {
    const bearer=req.headers.get("Authorization")||"";
    const idToken=bearer.startsWith("Bearer ")?bearer.slice(7):"";
    if(!idToken) return reply(401,{error:"Director sign-in required"},origin);
    const verified=await jwtVerify(idToken,JWKS,{issuer:`https://securetoken.google.com/${PROJECT_ID}`,audience:PROJECT_ID});
    if(verified.payload.sub!==DIRECTOR_UID) return reply(403,{error:"Only the authorized Director can manage accounts"},origin);
    const token=await accessToken();
    const director=await firestore(`users/${DIRECTOR_UID}`,token);
    if(!director || fields(director).active!==true || fields(director).role!=="director") return reply(403,{error:"Director account is not active"},origin);
    const body=await req.json();
    const op=String(body.operation||"");
    if(op==="create") {
      const kind=String(body.kind||""); const displayName=String(body.displayName||"").trim();
      const pass=String(body.password||""); const id=String(body.loginId||"");
      if(displayName.length<2||displayName.length>100||!/^[0-9]{6}$/.test(pass)) return reply(400,{error:"Enter a valid name and a password of exactly 6 digits"},origin);
      const login=normalize(kind,id);
      let linkedStudent:any=null;
      if(kind==="student") {
        const found=await findRecord("students","admissionNo",id.trim(),token);
        if(found.length!==1) return reply(400,{error:"Admission Number must match exactly one existing student record"},origin);
        linkedStudent=found[0];
      } else if(kind==="staff") {
        const byEmployeeId=await findRecord("staff","employeeId",id.trim(),token);
        const byStaffId=await findRecord("staff","staffId",id.trim(),token);
        const byLegacyId=await findRecord("staff","id",id.trim(),token);
        const found=[...new Map([...byEmployeeId,...byStaffId,...byLegacyId].map(x=>[x.name,x])).values()];
        if(found.length!==1) return reply(400,{error:"Employee ID must match exactly one existing staff profile. Check the Employee ID in Human Resources first."},origin);
        linkedStudent=found[0];
      } else {
        const admissionNos: string[] = Array.from(new Set<string>((Array.isArray(body.admissionNos)?body.admissionNos:[body.admissionNo]).map((x:any)=>String(x||"").trim()).filter((x:string)=>x.length>0)));
        if(!admissionNos.length||admissionNos.length>20) return reply(400,{error:"Parent account requires 1–20 linked Admission Numbers"},origin);
        const linkedStudents=[];
        for(const admissionNo of admissionNos){
          const found=await findRecord("students","admissionNo",admissionNo,token);
          if(found.length!==1) return reply(400,{error:`Admission Number ${admissionNo} must match exactly one existing student record`},origin);
          linkedStudents.push({admissionNo,studentDoc:found[0].name,studentId:found[0].name.split("/").pop(),studentData:found[0].data});
        }
        const children=linkedStudents.map(x=>({admissionNo:x.admissionNo,studentId:x.studentId,studentName:String(x.studentData.studentName||x.studentData.name||x.studentData.fullName||"").trim(),className:String(x.studentData.officeClassAllotted||x.studentData.className||x.studentData.allocatedClass||"").trim(),section:String(x.studentData.officeSectionAllotted||x.studentData.section||x.studentData.allocatedSection||"A").trim()||"A"}));
        const childClassSections=[...new Set(children.filter(x=>x.className).map(x=>x.className+"|"+x.section))];
        const childClasses=[...new Set(children.map(x=>x.className).filter(Boolean))];
        linkedStudent={admissionNo:linkedStudents[0].admissionNo,studentDoc:linkedStudents[0].studentDoc,admissionNos:linkedStudents.map(x=>x.admissionNo),studentDocs:linkedStudents.map(x=>x.studentDoc),studentIds:linkedStudents.map(x=>x.studentId),children,childClassSections,childClasses};
      }
      const registryPath=`accountIdRegistry/${enc(login.registry)}`;
      const existing=await firestore(registryPath,token);
      if(existing) {
        const staleUid=String(fields(existing).uid||"");
        const linkedProfile=staleUid && staleUid!==DIRECTOR_UID ? await firestore(`users/${enc(staleUid)}`,token) : null;
        if(linkedProfile) return reply(409,{error:"This ID is already assigned to an account"},origin);
        // Registry entry is orphaned: remove only this exact ID reservation, never school records.
        await deleteDocument(registryPath,token);
      }
      const created=await identity("accounts",token,{email:login.email,password:pass,displayName,disabled:false,returnSecureToken:false});
      createdUid=String(created.localId||"");
      if(!createdUid) throw new Error("Authentication did not return a user ID");
      const profile={uid:createdUid,role:kind,active:true,loginId:login.id,displayName,email:login.email,createdAt:new Date().toISOString(),createdBy:DIRECTOR_UID,...(kind==="student"?{admissionNo:id.trim(),studentDoc:linkedStudent.name}:kind==="staff"?{staffId:id.trim(),employeeId:id.trim(),staffCategory:String(body.staffCategory||"Other Staff"),designation:String(body.staffCategory||"Other Staff")}:{admissionNo:linkedStudent.admissionNo,studentDoc:linkedStudent.studentDoc,admissionNos:linkedStudent.admissionNos,studentDocs:linkedStudent.studentDocs,studentIds:linkedStudent.studentIds,children:linkedStudent.children,childClassSections:linkedStudent.childClassSections,childClasses:linkedStudent.childClasses})};
      try {
        await commit(token,[
          {update:{name:`projects/${PROJECT_ID}/databases/(default)/documents/users/${createdUid}`,fields:ff(profile)},currentDocument:{exists:false}},
          {update:{name:`projects/${PROJECT_ID}/databases/(default)/documents/${registryPath}`,fields:ff({uid:createdUid,kind,loginId:login.id,createdAt:new Date().toISOString()})},currentDocument:{exists:false}}
        ]);
        await identity("accounts:update",token,{localId:createdUid,disableUser:false,returnSecureToken:false});
      } catch(e) {
        // Remove both Firestore records as well as the disabled Auth user if activation fails.
        // The commit is atomic, so both documents exist or neither does.
        try { await deleteDocument(`users/${enc(createdUid)}`,token); } catch {}
        try { await deleteDocument(registryPath,token); } catch {}
        try { await identity("accounts:delete",token,{localId:createdUid}); } catch {}
        throw e;
      }
      return reply(200,{success:true,uid:createdUid,loginId:login.id,role:kind},origin);
    }
    const uid=String(body.uid||"");
    if(!uid||uid===DIRECTOR_UID) return reply(400,{error:"Invalid target account"},origin);
    const userDoc=await firestore(`users/${enc(uid)}`,token);
    if(!userDoc) return reply(404,{error:"Account profile not found"},origin);
    const profile=fields(userDoc);
    if(!["staff","student","parent"].includes(profile.role)) return reply(403,{error:"This account cannot be managed here"},origin);
    if(op==="syncParentLinks") {
      if(profile.role!=="parent") return reply(403,{error:"Only parent accounts can sync linked children"},origin);
      const admissionNos: string[] = Array.from(new Set<string>((Array.isArray(profile.admissionNos)?profile.admissionNos:[profile.admissionNo]).map((x:any)=>String(x||"").trim()).filter((x:string)=>x.length>0)));
      if(!admissionNos.length||admissionNos.length>20) return reply(400,{error:"Parent account must have 1–20 linked Admission Numbers"},origin);
      const linked=[];
      for(const admissionNo of admissionNos){
        const found=await findRecord("students","admissionNo",admissionNo,token);
        if(found.length!==1) return reply(400,{error:`Admission Number ${admissionNo} must match exactly one existing student record`},origin);
        const student=found[0].data;
        linked.push({admissionNo,studentDoc:found[0].name,studentId:found[0].name.split("/").pop(),studentName:String(student.studentName||student.name||student.fullName||"").trim(),className:String(student.officeClassAllotted||student.className||student.allocatedClass||"").trim(),section:String(student.officeSectionAllotted||student.section||student.allocatedSection||"A").trim()||"A"});
      }
      const children=linked.map(({admissionNo,studentId,studentName,className,section})=>({admissionNo,studentId,studentName,className,section}));
      const childClassSections=[...new Set(children.filter(x=>x.className).map(x=>x.className+"|"+x.section))];
      const childClasses=[...new Set(children.map(x=>x.className).filter(Boolean))];
      const studentIds=linked.map(x=>x.studentId);
      await commit(token,[{update:{name:userDoc.name,fields:ff({admissionNo:admissionNos[0],admissionNos,studentDocs:linked.map(x=>x.studentDoc),studentIds,children,childClassSections,childClasses,updatedAt:new Date().toISOString(),updatedBy:DIRECTOR_UID})},updateMask:{fieldPaths:["admissionNo","admissionNos","studentDocs","studentIds","children","childClassSections","childClasses","updatedAt","updatedBy"]}}]);
      return reply(200,{success:true,linkedChildren:children.length,childClassSections},origin);
    }
    if(op==="setActive") {
      const active=body.active===true;
      await identity("accounts:update",token,{localId:uid,disableUser:!active,returnSecureToken:false});
      const url=`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users/${enc(uid)}?updateMask.fieldPaths=active`;
      const res=await fetch(url,{method:"PATCH",headers:{Authorization:`Bearer ${token}`,"Content-Type":"application/json"},body:JSON.stringify({fields:ff({active})})});
      if(!res.ok){await identity("accounts:update",token,{localId:uid,disableUser:active,returnSecureToken:false});throw new Error("Profile status update failed; Auth status rolled back");}
      return reply(200,{success:true,active},origin);
    }
    if(op==="resetPassword") {
      const password=String(body.password||"");
      if(!/^[0-9]{6}$/.test(password)) return reply(400,{error:"Password must contain exactly 6 digits"},origin);
      await identity("accounts:update",token,{localId:uid,password,returnSecureToken:false});
      return reply(200,{success:true,passwordUpdated:true},origin);
    }
    return reply(400,{error:"Unsupported account operation"},origin);
  } catch(e) {
    return reply(400,{error:e instanceof Error?e.message:"Account operation failed"},origin);
  }
});
