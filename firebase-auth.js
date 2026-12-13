import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { createSchoolDataStore } from "./firestore-data.js?v=20261213-nested-v2";

const root = document.getElementById("mj-auth-root");
const appRoot = document.getElementById("mj-school-app");
if (appRoot) appRoot.hidden = true;
if (!root || !appRoot) {
  console.error("Missing #mj-auth-root or #mj-school-app integration anchors.");
} else if (!firebaseConfig.apiKey || firebaseConfig.apiKey.includes("PASTE_")) {
  root.innerHTML = '<section class="mj-auth-card"><h2>M.J. International School</h2><p>Firebase setup is incomplete.</p><p>Open <b>firebase-config.js</b> and add the Web API key from Firebase Project settings.</p></section>';
} else {
  const app = initializeApp(firebaseConfig);
  const auth = getAuth(app);
  const db = getFirestore(app);
  appRoot.hidden = true;

  root.innerHTML = `
    <section class="mj-auth-card">
      <h2>M.J. International School</h2>
      <p>School Management System · Secure sign in</p>
      <form id="mj-login-form">
        <label for="mj-email">Email / Student login ID</label>
        <input id="mj-email" type="text" autocomplete="username" required>
        <label for="mj-password">Password</label>
        <input id="mj-password" type="password" autocomplete="current-password" required>
        <button class="action" type="submit">Sign in</button>
        <button class="action" type="button" id="mj-forgot-password">Forgot password? Send reset email</button>
        <p id="mj-auth-message" role="status"></p>
      </form>
    </section>`;
  document.getElementById("mj-forgot-password").addEventListener("click", async () => {
    const message = document.getElementById("mj-auth-message");
    const login = document.getElementById("mj-email").value.trim();
    if (!login || !login.includes("@")) {
      message.textContent = "Enter your registered Director email address first. Student login IDs cannot use email reset.";
      return;
    }
    message.textContent = "Sending password reset email…";
    try {
      await sendPasswordResetEmail(auth, login);
      message.textContent = "Password reset email sent. Check your inbox and spam folder.";
    } catch (error) {
      message.textContent = "Could not send reset email: " + error.message;
    }
  });
  const form = document.getElementById("mj-login-form");
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const message = document.getElementById("mj-auth-message");
    const login = document.getElementById("mj-email").value.trim();
    const password = document.getElementById("mj-password").value;
    const email = login.includes("@") ? login : login + "@students.mj-school.local";
    message.textContent = "Signing in…";
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      message.textContent = error.code === "auth/invalid-credential"
        ? "Login ID or password is incorrect."
        : "Sign-in failed: " + error.message;
    }
  });

  onAuthStateChanged(auth, async user => {
    if (!user) {
      appRoot.hidden = true;
      root.hidden = false;
      return;
    }
    try {
      const userRef = doc(db, "users", user.uid);
      let snap = await getDoc(userRef);
      // Repair the already-identified Director profile if it is missing or inactive.
      // The Firestore rules independently restrict this write to the trusted Director UID.
      if (user.uid === "RBOpftGUzKhH5LZZmZsFYQzCb9s2" &&
          (!snap.exists() || snap.data().active !== true || snap.data().role !== "director")) {
        await setDoc(userRef, {
          displayName: "School Director",
          role: "director",
          active: true,
          assignedClasses: [],
          assignedSubjects: [],
          createdAt: snap.exists() && snap.data().createdAt ? snap.data().createdAt : serverTimestamp()
        }, { merge: true });
        snap = await getDoc(userRef);
      }
      if (!snap.exists() || snap.data().active !== true) {
        await signOut(auth);
        throw new Error("Your account has no active school role. Contact the Director.");
      }
      const profile = snap.data();
      root.hidden = false;
      window.mjSchoolAuth = { auth, db, user, profile };
      const safeName = String(profile.displayName || user.email || "User").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
      if (profile.role === "director") {
        const store = createSchoolDataStore(db, { user, profile });
        const migrationSets = [
          ["students","students","adm"],["charges","charges","id"],["payments","payments","id"],
          ["attendance","attendance","id"],["exams","exams","id"],["ledgerPayments","ledgerPayments","id"],
          ["teachers","teachers","id"],["teacherAttendance","teacherAttendance","id"],
          ["teacherLeaves","teacherLeaves","id"],["otherChargeDefs","otherChargeDefs","id"],
          ["uniformPrices","uniformPrices","id"],["bookPrices","bookPrices","id"],
          ["miscBills","miscBills","id"],["discounts","discounts","id"]
        ];
        root.innerHTML = `<section class="mj-auth-card" style="max-width:760px;max-height:92vh;overflow:auto">
          <h2>M.J. International School</h2><p>Welcome, <b>${safeName}</b> · Director</p>
          <h3>Safe Firebase Data Migration</h3>
          <p class="mj-warning">This screen copies records from this browser to Firestore. It does not delete local records and does not unlock school modules. Use the device/browser that contains your latest school records.</p>
          <p id="mj-migration-status" role="status">Checking local and cloud record counts…</p>
          <div id="mj-migration-list"></div>
          <p class="muted">Object settings such as class fee configuration and number counters are not included in this first migration screen. Photos and document scans also need a separate secure Storage migration.</p>
          <button type="button" class="action" id="mj-migrate-all">Copy all non-empty collections</button>
          <button type="button" class="secondary" id="mj-migration-refresh">Refresh counts</button>
          <button type="button" class="action" id="mj-logout">Sign out</button>
        </section>`;
        const status = document.getElementById("mj-migration-status");
        const list = document.getElementById("mj-migration-list");
        const esc = value => String(value).replace(/[&<>"]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[ch]));
        async function refreshMigrationCounts() {
          status.textContent = "Checking local and cloud record counts…";
          list.innerHTML = "";
          for (const [label, storageKey] of migrationSets) {
            let localCount = 0;
            try {
              const parsed = JSON.parse(localStorage.getItem(storageKey) || "[]");
              localCount = Array.isArray(parsed) ? parsed.length : 0;
            } catch { /* malformed local data is reported as zero here; import will show an error */ }
            let cloudCount = "—", cloudError = "";
            try { cloudCount = (await store.list(label)).length; }
            catch (error) { cloudError = error.message; }
            const row = document.createElement("div");
            row.style.cssText = "border:1px solid #dce4ee;border-radius:8px;padding:10px;margin:8px 0";
            row.innerHTML = `<b>${esc(label)}</b><p style="margin:5px 0">This browser: ${localCount} · Firebase: ${esc(cloudCount)}</p>
              <button type="button" class="action" data-migrate="${esc(label)}" ${localCount ? "" : "disabled"}>Copy to Firebase</button>
              <span class="muted">${esc(cloudError)}</span>`;
            list.appendChild(row);
          }
          status.textContent = "Counts checked. Review each collection before copying.";
        }
        list.addEventListener("click", async event => {
          const button = event.target.closest("button[data-migrate]");
          if (!button) return;
          const name = button.dataset.migrate;
          const mapping = migrationSets.find(item => item[0] === name);
          if (!mapping || !confirm("Copy " + name + " from this browser to Firebase? Local records will be kept.")) return;
          button.disabled = true;
          status.textContent = "Copying " + name + "…";
          try {
            const result = await store.importLocalCollection(mapping[0], mapping[1], mapping[2]);
            status.textContent = name + ": copied " + result.imported + " record(s); skipped " + result.skipped + ". Local data was not deleted.";
            await refreshMigrationCounts();
          } catch (error) {
            status.textContent = "Could not copy " + name + ": " + error.message;
            button.disabled = false;
          }
        });
        document.getElementById("mj-migrate-all").addEventListener("click", async event => {
          const button = event.currentTarget;
          const nonEmpty = [];
          for (const mapping of migrationSets) {
            let rows;
            try { rows = JSON.parse(localStorage.getItem(mapping[1]) || "[]"); }
            catch { status.textContent = "Stopped: local data for " + mapping[0] + " is not valid JSON. No further collections were copied."; return; }
            if (!Array.isArray(rows)) { status.textContent = "Stopped: " + mapping[0] + " is not stored as a list. No further collections were copied."; return; }
            if (rows.length) nonEmpty.push(mapping);
          }
          if (!nonEmpty.length) { status.textContent = "There are no non-empty local collections to copy."; return; }
          if (!confirm("Copy " + nonEmpty.length + " non-empty collections to Firebase, one by one? Existing local records will remain. Matching Firebase records may be updated. Do not close this page until it finishes.")) return;
          button.disabled = true;
          for (const control of list.querySelectorAll("button[data-migrate]")) control.disabled = true;
          let completed = 0;
          const failures = [];
          for (const mapping of nonEmpty) {
            status.textContent = "Copying " + mapping[0] + " (" + (completed + 1) + " of " + nonEmpty.length + ")…";
            try {
              const result = await store.importLocalCollection(mapping[0], mapping[1], mapping[2]);
              completed++;
              status.textContent = mapping[0] + ": copied " + result.imported + ", skipped " + result.skipped + ". Continuing…";
            } catch (error) {
              failures.push(mapping[0] + ": " + error.message);
              status.textContent = "Stopped at " + mapping[0] + ". Earlier collections remain copied; later collections were not attempted.";
              break;
            }
          }
          await refreshMigrationCounts();
          button.disabled = false;
          if (failures.length) status.textContent = "Migration stopped after " + completed + " collection(s). " + failures.join(" | ") + " Refresh counts to review. No local records were deleted.";
          else status.textContent = "Migration finished: " + completed + " non-empty collection(s) processed. Review the Firebase counts below. No local records were deleted.";
        });
        document.getElementById("mj-migration-refresh").addEventListener("click", refreshMigrationCounts);
        refreshMigrationCounts();
      } else {
        root.innerHTML = `<section class="mj-auth-card">
          <h2>Login successful</h2><p>Welcome, <b>${safeName}</b></p>
          <p class="mj-warning">School modules remain locked while the Firebase migration and role permissions are being verified.</p>
          <button type="button" class="action" id="mj-logout">Sign out</button>
        </section>`;
      }
      document.getElementById("mj-logout").addEventListener("click", () => signOut(auth));
    } catch (error) {
      root.hidden = false;
      root.innerHTML = '<section class="mj-auth-card"><h2>Access not enabled</h2><p>' +
        String(error.message).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])) +
        '</p></section>';
    }
  });
}