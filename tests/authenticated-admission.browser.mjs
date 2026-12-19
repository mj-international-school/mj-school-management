import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright";
import { build } from "esbuild";
import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser } from "firebase/auth";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";

const projectId = "demo-mj-school";
const app = initializeApp({ apiKey: "demo-api-key", authDomain: "demo-mj-school.firebaseapp.com", projectId }, "admission-browser-test");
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
      build.onLoad({ filter: /.*/, namespace: "firebase-sdk" }, args => ({
        contents: `export * from "${args.path}";`,
        loader: "js",
        resolveDir: process.cwd()
      }));
    }
  }]
});
const appBundle = builtApp.outputFiles[0].text;
const testEnv = await initializeTestEnvironment({ projectId, firestore: { rules: await (await import("node:fs/promises")).readFile("firestore.rules", "utf8") } });
const server = spawn("python3", ["-m", "http.server", "4173", "--bind", "127.0.0.1"], { cwd: process.cwd(), stdio: "ignore" });
let browser, credential;
try {
  let ready = false;
  for (let i=0;i<40;i++) { try { const r=await fetch("http://127.0.0.1:4173/fresh-app/"); if(r.ok){ready=true;break;} } catch {} await delay(250); }
  assert.equal(ready,true,"local app server should start");
  credential = await createUserWithEmailAndPassword(auth, "director-test@mj-school.local", "TestOnly-2027!");
  await testEnv.withSecurityRulesDisabled(async context => {
    const { doc, setDoc } = await import("firebase/firestore");
    await setDoc(doc(context.firestore(), "users", credential.user.uid), {
      displayName: "Temporary Test Director", role: "director", active: true,
      assignedClasses: [], assignedSubjects: []
    });
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/fresh-app/app.js", route => route.fulfill({ status: 200, contentType: "application/javascript", body: appBundle }));
  await page.goto("http://127.0.0.1:4173/fresh-app/", { waitUntil: "domcontentloaded" });
  await page.locator("#loginId").fill("director-test@mj-school.local");
  await page.locator("#password").fill("TestOnly-2027!");
  await page.getByRole("button", { name: "Sign in" }).click();
  try { await page.getByText("Temporary Test Director", { exact: true }).waitFor({ timeout: 15000 }); } catch (error) { console.error("Login diagnostic:", await page.locator("#loginMessage").textContent()); console.error("Visible notice:", await page.locator("#notice").textContent()); throw error; }
  await page.locator("#nav").getByRole("button", { name: "Students" }).click();
  await page.locator("#recordForm").waitFor();
  for (const field of ["admissionNo","studentName","className","section","dob","guardianName","phone","siblingName","siblingAdmissionNo","siblingGroup"]) {
    assert.ok(await page.locator(`[name="${field}"]`).count(), `admission field missing: ${field}`);
  }
  for (const field of ["fee","transportFee","discount"]) {
    assert.equal(await page.locator(`[name*="${field}" i]`).count(), 0, `fee field must not appear in admission form: ${field}`);
  }
  const dummy = {
    admissionNo: "TEST-AUTO-001", studentName: "Test Student", className: "Class 1",
    section: "A", dob: "01012018", guardianName: "Test Guardian", phone: "9000000001"
  };
  for (const [field, value] of Object.entries(dummy)) await page.locator(`[name="${field}"]`).fill(value);
  await page.locator("#recordForm button[type=submit]").click();
  await page.getByText("Saved successfully. Shared record ID: TEST-AUTO-001", { exact: true }).waitFor({ timeout: 10000 });
  assert.ok(await page.getByText("TEST-AUTO-001", { exact: true }).count(), "saved dummy admission should appear in records");
  console.log("Authenticated admission browser test passed: temporary emulator Director sign-in, Students screen, existing fields, no fee fields, and dummy admission save/read.");
} finally {
  if (browser) await browser.close();
  if (credential) { try { await deleteUser(credential.user); } catch {} }
  await testEnv.cleanup();
  server.kill("SIGTERM");
}
