import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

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
      root.innerHTML = `<section class="mj-auth-card">
        <h2>Identity verified</h2>
        <p>Signed in as <b>${String(profile.displayName || user.email || "User").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}</b></p>
        <p>Role: <b>${String(profile.role || "").replace(/_/g," ")}</b></p>
        <p class="mj-warning">The existing school modules still use browser-only storage. They are being migrated to Firestore before access is enabled. Your school records remain locked during this step.</p>
        <button type="button" class="action" id="mj-logout">Sign out</button>
      </section>`;
      document.getElementById("mj-logout").addEventListener("click", () => signOut(auth));
      window.mjSchoolAuth = { auth, db, user, profile };
    } catch (error) {
      root.hidden = false;
      root.innerHTML = '<section class="mj-auth-card"><h2>Access not enabled</h2><p>' +
        String(error.message).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])) +
        '</p></section>';
    }
  });
}