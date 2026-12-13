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
        root.innerHTML = `
          <section class="mj-auth-card" style="max-width:900px;max-height:94vh;overflow:auto">
            <h2>M.J. International School</h2>
            <p>Welcome, <b>${safeName}</b> · Director</p>
            <h3>School Dashboard</h3>
            <p class="mj-warning">Read-only preview: these figures are loaded from your existing Firebase records. No records are changed or copied.</p>
            <p id="mj-dashboard-status" role="status">Loading school records…</p>
            <div id="mj-dashboard-counts" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px"></div>
            <h3>Student Management</h3>
            <p>Add a student or select an existing record below to edit it. Saving updates Firebase without removing other fields.</p>
            <form id="mj-student-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">
              <label>Admission Number<input id="mj-student-admission" required maxlength="80"></label>
              <label>Student Name<input id="mj-student-name" required maxlength="120"></label>
              <label>Father's Name<input id="mj-student-father" maxlength="120"></label>
              <label>Class<input id="mj-student-class" maxlength="40"></label>
              <label>Section<input id="mj-student-section" maxlength="40"></label>
              <label>Roll Number<input id="mj-student-roll" maxlength="30"></label>
              <label>Date of Birth<input id="mj-student-dob" type="date"></label>
              <label>Parent Contact<input id="mj-student-contact" type="tel" maxlength="20"></label>
              <label style="grid-column:1/-1">Address<input id="mj-student-address" maxlength="500"></label>
              <div style="grid-column:1/-1">
                <button type="submit" class="action" id="mj-student-save">Save student</button>
                <button type="button" class="secondary" id="mj-student-clear">Clear form</button>
                <span id="mj-student-message" role="status"></span>
              </div>
            </form>
            <label for="mj-student-search">Search students</label>
            <input id="mj-student-search" type="search" placeholder="Search admission number, name or class">
            <h3>Student records</h3>
            <div id="mj-dashboard-students"></div>
            <button type="button" class="secondary" id="mj-dashboard-refresh">Refresh dashboard</button>
            <button type="button" class="action" id="mj-logout">Sign out</button>
          </section>`;
        const status = document.getElementById("mj-dashboard-status");
        const counts = document.getElementById("mj-dashboard-counts");
        const studentsPanel = document.getElementById("mj-dashboard-students");
        const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
        const dashboardSets = [
          ["Students","students"],["Fees","fees"],["Charges","charges"],
          ["Payments","payments"],["Attendance","attendance"],["Exams","exams"],
          ["Teachers","teachers"],["Homework","homework"],["Assessments","assessments"]
        ];
        const studentForm = document.getElementById("mj-student-form");
        const studentMessage = document.getElementById("mj-student-message");
        const studentSearch = document.getElementById("mj-student-search");
        let studentRows = [];
        let editingStudentId = "";
        const fieldIds = {
          admissionNo: "mj-student-admission", studentName: "mj-student-name",
          fatherName: "mj-student-father", class: "mj-student-class",
          section: "mj-student-section", rollNo: "mj-student-roll",
          dateOfBirth: "mj-student-dob", parentContact: "mj-student-contact",
          address: "mj-student-address"
        };
        function clearStudentForm() {
          studentForm.reset();
          editingStudentId = "";
          studentMessage.textContent = "";
          document.getElementById("mj-student-save").textContent = "Save student";
          document.getElementById("mj-student-admission").disabled = false;
        }
        function editStudent(id) {
          const row = studentRows.find(item => item.id === id);
          if (!row) return;
          editingStudentId = id;
          for (const [key, inputId] of Object.entries(fieldIds)) {
            document.getElementById(inputId).value = row[key] ?? (key === "studentName" ? row.name : key === "admissionNo" ? row.adm : "") ?? "";
          }
          document.getElementById("mj-student-admission").disabled = true;
          document.getElementById("mj-student-save").textContent = "Update student";
          studentMessage.textContent = "Editing " + (row.admissionNo || row.adm || id);
          studentForm.scrollIntoView({behavior:"smooth",block:"start"});
        }
        function renderStudents() {
          const query = studentSearch.value.trim().toLowerCase();
          const rows = studentRows.filter(row =>
            [row.admissionNo,row.adm,row.studentName,row.name,row.class,row.className,row.section]
              .some(value => String(value ?? "").toLowerCase().includes(query)));
          if (!rows.length) {
            studentsPanel.textContent = query ? "No matching students." : "No student records found.";
            return;
          }
          const table = document.createElement("div");
          table.style.cssText = "overflow:auto;border:1px solid #dce4ee;border-radius:8px";
          table.innerHTML = '<table style="width:100%;border-collapse:collapse;min-width:620px"><thead><tr><th style="text-align:left;padding:9px">Admission No.</th><th style="text-align:left;padding:9px">Student</th><th style="text-align:left;padding:9px">Class</th><th style="text-align:left;padding:9px">Section</th><th style="text-align:left;padding:9px">Action</th></tr></thead><tbody>' +
            rows.map(row => '<tr><td style="padding:9px;border-top:1px solid #e5eaf0">' + esc(row.admissionNo || row.adm || row.id) +
              '</td><td style="padding:9px;border-top:1px solid #e5eaf0">' + esc(row.studentName || row.name) +
              '</td><td style="padding:9px;border-top:1px solid #e5eaf0">' + esc(row.class || row.className) +
              '</td><td style="padding:9px;border-top:1px solid #e5eaf0">' + esc(row.section) +
              '</td><td style="padding:9px;border-top:1px solid #e5eaf0"><button type="button" class="secondary" data-edit-student="' + esc(row.id) + '">Edit</button></td></tr>').join("") +
            '</tbody></table>';
          table.querySelectorAll("[data-edit-student]").forEach(button =>
            button.addEventListener("click", () => editStudent(button.getAttribute("data-edit-student"))));
          studentsPanel.replaceChildren(table);
        }
        studentSearch.addEventListener("input", renderStudents);
        document.getElementById("mj-student-clear").addEventListener("click", clearStudentForm);
        studentForm.addEventListener("submit", async event => {
          event.preventDefault();
          const admissionNo = document.getElementById(fieldIds.admissionNo).value.trim();
          const studentName = document.getElementById(fieldIds.studentName).value.trim();
          if (!admissionNo || !studentName) {
            studentMessage.textContent = "Admission number and student name are required.";
            return;
          }
          const duplicate = studentRows.find(row =>
            String(row.admissionNo || row.adm || row.id) === admissionNo && row.id !== editingStudentId);
          if (duplicate) {
            studentMessage.textContent = "This admission number already exists. Search and edit that record instead.";
            return;
          }
          const data = {};
          for (const [key, inputId] of Object.entries(fieldIds)) {
            const value = document.getElementById(inputId).value.trim();
            if (value) data[key] = value;
          }
          data.updatedAt = new Date().toISOString();
          studentMessage.textContent = "Saving to Firebase…";
          document.getElementById("mj-student-save").disabled = true;
          try {
            const recordId = editingStudentId || admissionNo;
            await store.put("students", recordId, data);
            studentMessage.textContent = "Student saved successfully.";
            clearStudentForm();
            studentMessage.textContent = "Student saved successfully.";
            await refreshDashboard();
          } catch (error) {
            studentMessage.textContent = "Could not save: " + error.message;
          } finally {
            document.getElementById("mj-student-save").disabled = false;
          }
        });
        async function refreshDashboard() {
          status.textContent = "Loading existing Firebase records…";
          counts.innerHTML = "";
          studentsPanel.textContent = "";
          const loaded = {};
          const errors = [];
          for (const [label, key] of dashboardSets) {
            try {
              loaded[key] = await store.list(key);
              const tile = document.createElement("div");
              tile.style.cssText = "border:1px solid #dce4ee;border-radius:10px;padding:12px;background:#f8fafc";
              tile.innerHTML = '<div style="font-size:13px;color:#526174">' + esc(label) +
                '</div><div style="font-size:26px;font-weight:700">' + loaded[key].length + '</div>';
              counts.appendChild(tile);
            } catch (error) {
              errors.push(label + ": " + error.message);
              const tile = document.createElement("div");
              tile.style.cssText = "border:1px solid #f2c7c7;border-radius:10px;padding:12px";
              tile.innerHTML = '<div style="font-size:13px">' + esc(label) +
                '</div><div style="font-size:13px;color:#a33">Could not load</div>';
              counts.appendChild(tile);
            }
          }
          studentRows = loaded.students || [];
          renderStudents();
          status.textContent = errors.length
            ? "Dashboard loaded with some access/read errors: " + errors.join(" | ")
            : "Connected to Firebase. Read-only dashboard loaded successfully.";
        }
        document.getElementById("mj-dashboard-refresh").addEventListener("click", refreshDashboard);
        refreshDashboard();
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