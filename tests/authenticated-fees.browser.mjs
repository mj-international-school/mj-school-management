import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { build } from "esbuild";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser } from "firebase/auth";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, getDoc, getDocs, collection } from "firebase/firestore";

const projectId = "demo-mj-school";
const app = initializeApp({ apiKey: "demo-api-key", authDomain: "demo-mj-school.firebaseapp.com", projectId }, "fees-browser-test");
const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const builtApp = await build({
  entryPoints: ["fresh-app/app.js"], bundle: true, format: "esm", platform: "browser", write: false,
  plugins: [{
    name: "firebase-cdn-to-local-sdk",
    setup(build) {
      const modules = {
        "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js": "firebase/app",
        "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js": "firebase/auth",
        "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js": "firebase/firestore",
        "https://www.gstatic.com/firebasejs/10.14.1/firebase-storage.js": "firebase/storage"
      };
      build.onResolve({ filter: /^https:/ }, args => modules[args.path] ? ({ path: modules[args.path], namespace: "firebase-sdk" }) : undefined);
      build.onLoad({ filter: /.*/, namespace: "firebase-sdk" }, args => ({ contents: `export * from "${args.path}";`, loader: "js", resolveDir: process.cwd() }));
    }
  }]
});
const appBundle = builtApp.outputFiles[0].text;
const fs = await import("node:fs/promises");
const testEnv = await initializeTestEnvironment({ projectId, firestore: { rules: await fs.readFile("firestore.rules", "utf8") } });
const server = spawn("python3", ["-m", "http.server", "4174", "--bind", "127.0.0.1"], { cwd: process.cwd(), stdio: "ignore" });
let browser, credential;
const admissionNo = "TEST-FEE-001", month = "012027";
try {
  let ready = false;
  for (let i=0;i<40;i++) { try { const r=await fetch("http://127.0.0.1:4174/fresh-app/"); if(r.ok){ready=true;break;} } catch {} await delay(250); }
  assert.equal(ready,true,"local app server should start");
  credential = await createUserWithEmailAndPassword(auth, "fees-director-test@mj-school.local", "TestOnly-2027!");
  await testEnv.withSecurityRulesDisabled(async context => {
    const db=context.firestore();
    await setDoc(doc(db,"users",credential.user.uid),{displayName:"Temporary Fees Director",role:"director",active:true,assignedClasses:[],assignedSubjects:[]});
    await setDoc(doc(db,"schoolDataFresh2027","students","records",admissionNo),{
      admissionNo,studentName:"Fee Test Student",className:"Class 1",section:"A",guardianName:"Test Guardian",phone:"9000000002"
    });
  });
  browser = await chromium.launch({headless:true});
  const page = await browser.newPage({viewport:{width:390,height:844}});
  page.on("dialog", async dialog => { await dialog.accept(dialog.message().includes("frequency") ? "Quarterly" : month); });
  await page.route("**/fresh-app/app.js", route => route.fulfill({status:200,contentType:"application/javascript",body:appBundle}));
  await page.goto("http://127.0.0.1:4174/fresh-app/",{waitUntil:"domcontentloaded"});
  await page.locator("#loginId").fill("fees-director-test@mj-school.local");
  await page.locator("#password").fill("TestOnly-2027!");
  await page.getByRole("button",{name:"Sign in"}).click();
  await page.getByText("Temporary Fees Director",{exact:true}).waitFor({timeout:15000});

  await page.locator("#nav").getByRole("button",{name:"Fees & Payments"}).click();
  await page.getByRole("button",{name:"Fee Structure"}).click();
  const form=page.locator("#recordForm");
  await form.locator('[name="className"]').fill("Class 1");
  await form.locator('[name="feeHead"]').fill("Tuition Fee");
  await form.locator('[name="amount"]').fill("5000");
  await form.locator('[name="frequency"]').selectOption({label:"Monthly"});
  await form.locator('button[type="submit"]').click();
  await page.getByText(/Saved successfully/).waitFor({timeout:10000});

  await page.locator("#nav").getByRole("button",{name:"Fees & Payments"}).click();
  await page.getByRole("button",{name:"Student Transport Fees"}).click();
  const transport=page.locator("#recordForm");
  await transport.locator('[name="admissionNo"]').fill(admissionNo);
  await transport.locator('[name="studentName"]').fill("Fee Test Student");
  await transport.locator('[name="route"]').fill("Route Test");
  await transport.locator('[name="monthlyFee"]').fill("1000");
  await transport.locator('[name="effectiveFrom"]').fill("01012027");
  await transport.locator('[name="status"]').selectOption({label:"Active"});
  await transport.locator('button[type="submit"]').click();
  await page.getByText(new RegExp("Saved successfully.*"+admissionNo)).waitFor({timeout:10000});

  await page.locator("#nav").getByRole("button",{name:"Fees & Payments"}).click();
  await page.getByRole("button",{name:"Generate monthly charges"}).click();
  await page.getByText(/Generated \d+ new monthly charges/).waitFor({timeout:10000}).catch(async error=>{ throw new Error("Monthly generation notice missing. Page text: "+(await page.locator("body").innerText())+"; original: "+error.message); });
  const generationNotice=await page.locator("body").innerText();
  assert.match(generationNotice,/Generated \d+ new monthly charges/,"monthly charge generation should report its created charge count");
  let generatedCharges=[];
  await testEnv.withSecurityRulesDisabled(async context=>{
    const snap=await getDocs(collection(context.firestore(),"schoolDataFresh2027","charges","records"));
    generatedCharges=snap.docs.map(item=>({id:item.id,...item.data()})).filter(item=>item.admissionNo===admissionNo&&item.period===month);
  });
  const feeDoc=generatedCharges.find(item=>item.feeHead==="Tuition Fee"&&item.recordType==="charges");
  const transportDoc=generatedCharges.find(item=>item.feeHead==="Transport"&&item.recordType==="charges");
  assert.ok(feeDoc,"monthly tuition charge should exist for the test student; generated records: "+JSON.stringify(generatedCharges));
  assert.ok(transportDoc,"monthly transport charge should exist for the test student; generated records: "+JSON.stringify(generatedCharges));
  assert.equal(feeDoc.amount,5000,"monthly class fee should be generated");
  assert.equal(transportDoc.amount,1000,"separately configured transport fee should be generated");

  await page.locator("#nav").getByRole("button",{name:"Fees & Payments"}).click();
  await page.getByRole("button",{name:"Payments",exact:true}).click();
  const payment=page.locator("#recordForm");
  await payment.locator('[name="date"]').fill("01012027");
  await payment.locator('[name="receiptNo"]').fill("TEST-RECEIPT-001");
  await payment.locator('[name="admissionNo"]').fill(admissionNo);
  await payment.locator('[name="studentName"]').fill("Fee Test Student");
  await payment.locator('[name="amount"]').fill("1000");
  await payment.locator('[name="mode"]').selectOption({label:"Cash"});
  await payment.locator('[name="reference"]').fill("EMULATOR-TEST");
  await payment.locator('button[type="submit"]').click();
  await page.getByText(/Saved successfully.*TEST-RECEIPT-001/).waitFor({timeout:10000});
  let paymentDoc=null;
  await testEnv.withSecurityRulesDisabled(async context=>{
    const snap=await getDoc(doc(context.firestore(),"schoolDataFresh2027","payments","records","TEST-RECEIPT-001"));
    paymentDoc=snap.exists()?snap.data():null;
  });
  assert.equal(paymentDoc?.amount,1000,"payment receipt should be saved");
  console.log("Authenticated Fees & Payments browser test passed: Director sign-in, fee structure, separate transport assignment, monthly tuition and transport charge generation, and payment receipt save/read.");
} finally {
  if(browser) await browser.close();
  if(credential){try{await deleteUser(credential.user)}catch{}}
  await testEnv.cleanup();
  server.kill("SIGTERM");
}
