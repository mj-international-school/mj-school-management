import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { createSchoolDataStore } from "./firestore-data.js?v=20261214-scoped-read-7";

const root = document.getElementById("mj-auth-root");
const appRoot = document.getElementById("mj-school-app");
const DIRECTOR_UID = "RBOpftGUzKhH5LZZmZsFYQzCb9s2";
const COLLECTIONS = [
  "students", "charges", "payments", "attendance", "exams", "ledgerPayments",
  "teachers", "teacherAttendance", "teacherLeaves", "otherChargeDefs",
  "uniformPrices", "bookPrices", "miscBills", "discounts", "homework"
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
        <p>School Management System · Secure Director sign in</p>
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
      const email = login.includes("@") ? login : login + "@students.mj-school.local";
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
        console.error("Director sign-in error:", error);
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

    window.mjSchoolAuth = { auth, db, user, profile };
    appRoot.hidden = false;
    root.hidden = true;
    if (status) status.textContent = "Connected · Cloud records loaded.";
    if (typeof window.refresh === "function") window.refresh();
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
      if (liveStatus) liveStatus.textContent = "Signed in. Verifying Director access…";
      await bootstrapDirector(user);
    } catch (error) {
      appRoot.hidden = true;
      pendingAuthError = error.message;
      if (auth.currentUser) await signOut(auth);
      else renderLogin(pendingAuthError);
    }
  });
}
