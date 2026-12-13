import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";
import { createSchoolDataStore } from "./firestore-data.js?v=20261213-migration-v6";
import { mountFeeManagement } from "./fee-module.js?v=20261213-fees-v3";
import { mountRoleDashboard } from "./role-dashboard.js?v=20261213-role-v5";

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
        root.hidden = false;
        appRoot.hidden = true;
        root.innerHTML = `<section class="mj-auth-card">
          <h2>Account awaiting school activation</h2>
          <p>Your login is valid, but the Director has not assigned an active school role yet.</p>
          <p><b>Your Firebase user ID (UID)</b></p>
          <input id="mj-pending-uid" readonly value="${String(user.uid).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]))}">
          <button type="button" class="secondary" id="mj-copy-uid">Copy UID</button>
          <p>Share this UID with the school Director so your role and admission/class details can be assigned.</p>
          <button type="button" class="action" id="mj-pending-logout">Sign out</button>
        </section>`;
        document.getElementById("mj-copy-uid").addEventListener("click", async () => {
          try { await navigator.clipboard.writeText(user.uid); } catch { document.getElementById("mj-pending-uid").select(); }
        });
        document.getElementById("mj-pending-logout").addEventListener("click", () => signOut(auth));
        return;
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
          ["miscBills","miscBills","id"],["discounts","discounts","id"],
          ["schoolSettings","classFees","id"],["schoolSettings","numberCounters","id"]
        ];
        root.innerHTML = `
          <section class="mj-auth-card" style="max-width:900px;max-height:94vh;overflow:auto">
            <h2>M.J. International School</h2>
            <p>Welcome, <b>${safeName}</b> · Director</p>
            <h3>School Dashboard</h3>
            <p class="mj-warning">Read-only preview: these figures are loaded from your existing Firebase records. No records are changed or copied.</p>
            <p id="mj-dashboard-status" role="status">Loading school records…</p>
            <div id="mj-dashboard-counts" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px"></div>
            <h3>Staff & Parent Account Roles</h3>
            <p>Create a Firebase Authentication email/password account first. When that person signs in once, their UID appears on their pending-activation screen. Enter that UID here to assign the role. Only the Director can activate or change roles.</p>
            <form id="mj-role-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px">
              <label>Firebase UID *<input id="mj-role-uid" required maxlength="128"></label>
              <label>Display name *<input id="mj-role-name" required maxlength="120"></label>
              <label>Role *<select id="mj-role-name-select"><option value="principal">Principal</option><option value="vice_principal">Vice Principal</option><option value="teacher">Teacher</option><option value="accountant">Accountant</option><option value="parent">Parent</option><option value="student">Student</option></select></label>
              <label>Admission number (parent/student)<input id="mj-role-admission" maxlength="80"></label>
              <label>Assigned classes (comma separated)<input id="mj-role-classes" placeholder="Class 1, Class 2"></label>
              <label>Assigned subjects (comma separated)<input id="mj-role-subjects" placeholder="English, Mathematics"></label>
              <div style="grid-column:1/-1"><button type="submit" class="action">Save / activate role</button><span id="mj-role-message" role="status"></span></div>
            </form>
            <h3>Data Migration Safety Check</h3>
            <p>Run a read-only audit of browser records before any migration. This check does not copy, edit or delete records.</p>
            <button type="button" class="secondary" id="mj-migration-audit">Run migration audit</button>
            <p id="mj-migration-status" role="status" aria-live="polite"></p>
            <div id="mj-migration-results" style="overflow:auto"></div>
            <h3>Student Management / छात्र प्रबंधन</h3>
            <p id="mj-student-intro">Add, view, search and update student admission records. Records are saved to Firebase.</p>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0">
              <label for="mj-student-language">Form language / भाषा</label>
              <select id="mj-student-language" style="max-width:150px"><option value="en">English</option><option value="hi">हिन्दी</option></select>
            </div>
            <form id="mj-student-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">
              <label><span data-en="Admission Number *" data-hi="नामांकन संख्या *">Admission Number *</span><input id="mj-student-admission" required maxlength="80" autocomplete="off"></label>
              <label><span data-en="Student Name *" data-hi="विद्यार्थी का नाम *">Student Name *</span><input id="mj-student-name" required maxlength="120" autocomplete="name"></label>
              <label><span data-en="Father's Name *" data-hi="पिता का नाम *">Father's Name *</span><input id="mj-student-father" required maxlength="120"></label>
              <label><span data-en="Mother's Name" data-hi="माता का नाम">Mother's Name</span><input id="mj-student-mother" maxlength="120"></label>
              <label><span data-en="Class *" data-hi="कक्षा *">Class *</span><select id="mj-student-class" required><option value="">Select class</option><option>Play House</option><option>Nursery</option><option>LKG</option><option>UKG</option><option>Class 1</option><option>Class 2</option><option>Class 3</option><option>Class 4</option><option>Class 5</option><option>Class 6</option><option>Class 7</option><option>Class 8</option><option>Class 9</option><option>Class 10</option></select></label>
              <label><span data-en="Section" data-hi="सेक्शन">Section</span><select id="mj-student-section"><option value="">Select section</option><option>A</option><option>B</option><option>C</option><option>D</option></select></label>
              <label><span data-en="Roll Number" data-hi="अनुक्रमांक">Roll Number</span><input id="mj-student-roll" maxlength="30"></label>
              <label><span data-en="Date of Birth" data-hi="जन्म तिथि">Date of Birth</span><input id="mj-student-dob" type="date"></label>
              <label><span data-en="Gender" data-hi="लिंग">Gender</span><select id="mj-student-gender"><option value="">Select</option><option value="Male">Male / पुरुष</option><option value="Female">Female / महिला</option><option value="Other">Other / अन्य</option></select></label>
              <label><span data-en="Admission Date" data-hi="प्रवेश तिथि">Admission Date</span><input id="mj-student-admission-date" type="date"></label>
              <label><span data-en="Parent Contact *" data-hi="अभिभावक का मोबाइल नंबर *">Parent Contact *</span><input id="mj-student-contact" type="tel" inputmode="numeric" pattern="[0-9+() -]{8,18}" required maxlength="18"></label>
              <label><span data-en="Parent Email" data-hi="अभिभावक का ईमेल">Parent Email</span><input id="mj-student-email" type="email" maxlength="160"></label>
              <label style="grid-column:1/-1"><span data-en="Address" data-hi="पता">Address</span><textarea id="mj-student-address" maxlength="500" rows="2" style="width:100%;padding:10px;border:1px solid #ccd5e0;border-radius:7px"></textarea></label>
              <div style="grid-column:1/-1">
                <button type="submit" class="action" id="mj-student-save">Save student / विद्यार्थी सुरक्षित करें</button>
                <button type="button" class="secondary" id="mj-student-clear">Clear form / फॉर्म साफ करें</button>
                <span id="mj-student-message" role="status" aria-live="polite"></span>
              </div>
            </form>
            <label for="mj-student-search">Search students</label>
            <input id="mj-student-search" type="search" placeholder="Search admission number, name or class">
            <button type="button" class="secondary" id="mj-build-roster">Build / update teacher-safe class roster</button>
            <p id="mj-roster-status" role="status"></p>
            <h3>Fees Management / शुल्क प्रबंधन</h3>
            <p>Set class-wise monthly fees and record payments against existing fee invoices. No fee invoices are generated automatically.</p>
            <div style="border:1px solid #dce4ee;border-radius:10px;padding:12px;margin:10px 0">
              <h4>Monthly fee structure</h4>
              <p>Enter the monthly tuition fee for each class. These rates are saved in Firebase and can be changed later.</p>
              <div id="mj-fee-rates" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px"></div>
              <button type="button" class="action" id="mj-fee-rates-save">Save fee structure</button>
              <span id="mj-fee-rates-message" role="status"></span>
            </div>
            <div style="border:1px solid #dce4ee;border-radius:10px;padding:12px;margin:10px 0">
              <h4>Collect fee / शुल्क जमा करें</h4>
              <label>Fee invoice / विद्यार्थी का बिल<select id="mj-fee-invoice" style="width:100%"><option value="">Select an existing invoice</option></select></label>
              <label>Payment date<input id="mj-fee-date" type="date"></label>
              <label>Amount received (₹)<input id="mj-fee-amount" type="number" min="1" step="0.01"></label>
              <label>Payment mode<select id="mj-fee-mode"><option>Cash</option><option>UPI</option><option>Bank Transfer</option><option>Debit Card</option><option>Credit Card</option><option>Cheque</option></select></label>
              <label>Transaction/reference number<input id="mj-fee-reference" maxlength="100"></label>
              <button type="button" class="action" id="mj-fee-collect">Save payment &amp; create receipt</button>
              <p id="mj-fee-payment-message" role="status"></p>
              <div id="mj-fee-receipt"></div>
            </div>
            <h4>Recent fee payments</h4>
            <div id="mj-fee-payments-list"></div>
            <h3>Student records</h3>
            <div id="mj-dashboard-students"></div>
            <button type="button" class="secondary" id="mj-dashboard-refresh">Refresh dashboard</button>
            <button type="button" class="action" id="mj-logout">Sign out</button>
          </section>`;
        const status = document.getElementById("mj-dashboard-status");
        const counts = document.getElementById("mj-dashboard-counts");
        const studentsPanel = document.getElementById("mj-dashboard-students");
        const migrationButton = document.getElementById("mj-migration-audit");
        const migrationStatus = document.getElementById("mj-migration-status");
        const migrationResults = document.getElementById("mj-migration-results");
        const esc = value => String(value ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
        migrationButton.addEventListener("click", async () => {
          migrationButton.disabled = true;
          migrationStatus.textContent = "Checking browser and cloud records. No data will be changed…";
          migrationResults.replaceChildren();
          try {
            const audits = await Promise.all(migrationSets.map(([name,key,idField]) =>
              store.auditLocalCollection(name,key,idField)));
            const table = document.createElement("table");
            table.style.cssText = "width:100%;border-collapse:collapse;min-width:650px";
            table.innerHTML = "<thead><tr><th>Collection</th><th>Local records</th><th>Ready</th><th>Already in cloud</th><th>Duplicate IDs</th><th>Photo scans kept local</th><th>Invalid rows</th></tr></thead>";
            const body = document.createElement("tbody");
            audits.forEach(item => {
              const tr = document.createElement("tr");
              [item.collection,item.total,item.readyToImport,item.alreadyInCloud.length,item.duplicateIds.length,item.recordsWithPhotos || 0,item.invalid].forEach(value => {
                const td = document.createElement("td");
                td.textContent = String(value);
                td.style.cssText = "padding:8px;border-top:1px solid #e5eaf0";
                tr.appendChild(td);
              });
              body.appendChild(tr);
            });
            table.appendChild(body);
            migrationResults.appendChild(table);
            const totals = audits.reduce((sum,item) => ({
              local:sum.local+item.total, ready:sum.ready+item.readyToImport,
              existing:sum.existing+item.alreadyInCloud.length,
              duplicates:sum.duplicates+item.duplicateIds.length, photos:sum.photos+(item.recordsWithPhotos||0), invalid:sum.invalid+item.invalid
            }),{local:0,ready:0,existing:0,duplicates:0,photos:0,invalid:0});
            migrationStatus.textContent = "Audit complete — " + totals.local + " local record(s), " +
              totals.ready + " eligible for a future import, " + totals.existing +
              " already in cloud, " + totals.duplicates + " duplicate ID(s), " +
              totals.invalid + " invalid row(s). Nothing was copied or changed.";
          } catch(error) {
            migrationStatus.textContent = "Audit could not finish: " + error.message;
          } finally {
            migrationButton.disabled = false;
          }
        });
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
          fatherName: "mj-student-father", motherName: "mj-student-mother",
          class: "mj-student-class", section: "mj-student-section",
          rollNo: "mj-student-roll", dateOfBirth: "mj-student-dob",
          gender: "mj-student-gender", admissionDate: "mj-student-admission-date",
          parentContact: "mj-student-contact", parentEmail: "mj-student-email",
          address: "mj-student-address"
        };
        const languageSelect = document.getElementById("mj-student-language");
        languageSelect.addEventListener("change", () => {
          document.querySelectorAll("[data-en][data-hi]").forEach(node => {
            node.textContent = node.getAttribute(languageSelect.value === "hi" ? "data-hi" : "data-en");
          });
        });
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
            document.getElementById(inputId).value = row[key] ?? (key === "studentName" ? row.name : key === "admissionNo" ? row.adm : key === "class" ? (row.className || row.cls) : "") ?? "";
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
        document.getElementById("mj-build-roster").addEventListener("click", async () => {
          const button = document.getElementById("mj-build-roster");
          const output = document.getElementById("mj-roster-status");
          button.disabled = true;
          output.textContent = "Creating a minimal teacher roster from existing cloud student records. Student records will not be changed or deleted…";
          try {
            const result = await store.syncClassRoster();
            output.textContent = "Roster updated: " + result.rosterRecordsWritten + " records from " + result.scanned + " cloud student records. No student records were modified or deleted.";
          } catch(error) { output.textContent = "Roster update failed: " + error.message; }
          finally { button.disabled = false; }
        });
        document.getElementById("mj-student-clear").addEventListener("click", clearStudentForm);
        studentForm.addEventListener("submit", async event => {
          event.preventDefault();
          const admissionNo = document.getElementById(fieldIds.admissionNo).value.trim();
          const studentName = document.getElementById(fieldIds.studentName).value.trim();
          const fatherName = document.getElementById(fieldIds.fatherName).value.trim();
          const className = document.getElementById(fieldIds.class).value.trim();
          const parentContact = document.getElementById(fieldIds.parentContact).value.trim();
          if (!admissionNo || !studentName || !fatherName || !className || !parentContact) {
            studentMessage.textContent = languageSelect.value === "hi"
              ? "नामांकन संख्या, विद्यार्थी का नाम, पिता का नाम, कक्षा और मोबाइल नंबर अनिवार्य हैं।"
              : "Admission number, student name, father's name, class and parent contact are required.";
            return;
          }
          if (!/^[0-9+() -]{8,18}$/.test(parentContact)) {
            studentMessage.textContent = "Enter a valid parent contact number.";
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
          data.admissionNo = admissionNo;
          data.className = data.class || data.className || "";
          data.updatedAt = new Date().toISOString();
          studentMessage.textContent = "Saving to Firebase…";
          document.getElementById("mj-student-save").disabled = true;
          try {
            const recordId = editingStudentId || admissionNo;
            await store.putStudent(data);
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
        const feeClasses = ["Play House","Nursery","LKG","UKG",...Array.from({length:10},(_,i)=>"Class "+(i+1))];
        const feeRatesBox = document.getElementById("mj-fee-rates");
        const feeInvoiceSelect = document.getElementById("mj-fee-invoice");
        const feeRatesMessage = document.getElementById("mj-fee-rates-message");
        const feePaymentMessage = document.getElementById("mj-fee-payment-message");
        const feeDateInput = document.getElementById("mj-fee-date");
        feeDateInput.value = new Date().toISOString().slice(0,10);
        const feeRateInputs = new Map();
        feeClasses.forEach((className,index) => {
          const label = document.createElement("label");
          label.textContent = className + " (₹/month)";
          const input = document.createElement("input");
          input.type = "number"; input.min = "0"; input.step = "1";
          input.id = "mj-fee-rate-" + index;
          input.placeholder = "Monthly fee";
          label.appendChild(input); feeRatesBox.appendChild(label);
          feeRateInputs.set(className,input);
        });
        let feeCharges = [], feePayments = [], feeStudents = [];
        const feeStudentName = adm => {
          const row = feeStudents.find(x => String(x.admissionNo || x.adm || x.id) === String(adm));
          return row ? (row.studentName || row.name || "Student") : "Student";
        };
        async function loadFeeModule() {
          feePaymentMessage.textContent = "Loading fee records…";
          try {
            const [settings,charges,payments,students] = await Promise.all([
              store.list("schoolSettings"),store.list("charges"),store.list("payments"),store.list("students")
            ]);
            const structure = settings.find(x => x.id === "feeStructure") || {};
            const rates = structure.classFees || {};
            feeRateInputs.forEach((input,className) => input.value = rates[className] ?? "");
            feeCharges = charges; feePayments = payments; feeStudents = students;
            const dueInvoices = feeCharges.filter(c => {
              const paid = feePayments.filter(p => p.chargeId === c.id).reduce((sum,p)=>sum+Number(p.amount||0),0);
              return Number(c.amount||0) - paid > 0;
            });
            feeInvoiceSelect.innerHTML = '<option value="">Select an existing invoice</option>' +
              dueInvoices.map(c => {
                const paid = feePayments.filter(p => p.chargeId === c.id).reduce((sum,p)=>sum+Number(p.amount||0),0);
                const remaining = Math.max(0,Number(c.amount||0)-paid);
                return '<option value="' + esc(c.id) + '">' + esc(c.invoiceNo || c.id) + ' · ' +
                  esc(feeStudentName(c.adm)) + ' · ' + esc(c.month || "") + ' · Due ₹' + remaining.toFixed(2) + '</option>';
              }).join("");
            document.getElementById("mj-fee-payments-list").innerHTML = feePayments.slice().reverse().slice(0,30).map(p =>
              '<div style="padding:8px;border-bottom:1px solid #e5eaf0">' + esc(p.receiptNo || p.id) +
              ' · ' + esc(feeStudentName(p.adm)) + ' · ₹' + Number(p.amount||0).toFixed(2) +
              ' · ' + esc(p.date || "") + ' · ' + esc(p.mode || "") +
              ' <button type="button" class="secondary" data-print-fee="' + esc(p.id) + '">Print receipt</button></div>'
            ).join("") || "No payments recorded yet.";
            document.querySelectorAll("[data-print-fee]").forEach(button => button.addEventListener("click",()=>printFeeReceipt(button.getAttribute("data-print-fee"))));
            feePaymentMessage.textContent = "Fee records loaded. Existing invoices only; no new dues were generated.";
          } catch(error) {
            feePaymentMessage.textContent = "Could not load fee records: " + error.message;
          }
        }
        document.getElementById("mj-fee-rates-save").addEventListener("click",async()=>{
          const classFees = {};
          for (const [className,input] of feeRateInputs) {
            const raw = input.value.trim();
            if (raw !== "") {
              const amount = Number(raw);
              if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) {
                feeRatesMessage.textContent = "Enter valid monthly fees (₹0 to ₹10,00,000).";
                return;
              }
              classFees[className] = amount;
            }
          }
          feeRatesMessage.textContent = "Saving fee structure…";
          try {
            await store.put("schoolSettings","feeStructure",{classFees,updatedAt:new Date().toISOString()});
            feeRatesMessage.textContent = "Fee structure saved successfully.";
          } catch(error) { feeRatesMessage.textContent = "Save failed: " + error.message; }
        });
        function printFeeReceipt(paymentId) {
          const p = feePayments.find(x=>x.id===paymentId);
          if(!p) return;
          const charge = feeCharges.find(x=>x.id===p.chargeId) || {};
          const html = '<!doctype html><html><head><title>Fee Receipt</title><style>body{font:16px Arial;padding:28px;color:#182b42}h1{text-align:center}table{width:100%;border-collapse:collapse;margin-top:20px}td{padding:10px;border:1px solid #bbb}.muted{text-align:center;color:#555}</style></head><body><h1>M.J. International School</h1><p class="muted">Mela Road, Lohia Nagar, Sitamarhi, Bihar</p><h2>Fee Receipt</h2><p>Receipt No.: '+esc(p.receiptNo||p.id)+'</p><p>Date: '+esc(p.date||"")+'</p><table><tr><td>Student</td><td>'+esc(feeStudentName(p.adm))+'</td></tr><tr><td>Admission No.</td><td>'+esc(p.adm)+'</td></tr><tr><td>Fee Month</td><td>'+esc(p.month||charge.month||"")+'</td></tr><tr><td>Invoice</td><td>'+esc(charge.invoiceNo||"")+'</td></tr><tr><td>Amount Paid</td><td>₹'+Number(p.amount||0).toFixed(2)+'</td></tr><tr><td>Mode</td><td>'+esc(p.mode||"")+'</td></tr><tr><td>Reference</td><td>'+esc(p.reference||"")+'</td></tr></table><p style="margin-top:50px;text-align:right">Authorised Signature</p><script>window.onload=()=>window.print()<\/script></body></html>';
          const win=window.open("","_blank");
          if(!win){feePaymentMessage.textContent="Allow pop-ups to print the receipt.";return;}
          win.document.open();win.document.write(html);win.document.close();
        }
        document.getElementById("mj-fee-collect").addEventListener("click",async()=>{
          const chargeId=feeInvoiceSelect.value;
          const amount=Number(document.getElementById("mj-fee-amount").value);
          const date=feeDateInput.value;
          const charge=feeCharges.find(c=>c.id===chargeId);
          if(!charge){feePaymentMessage.textContent="Select an existing fee invoice first.";return;}
          const alreadyPaid=feePayments.filter(p=>p.chargeId===chargeId).reduce((sum,p)=>sum+Number(p.amount||0),0);
          const remaining=Math.max(0,Number(charge.amount||0)-alreadyPaid);
          if(!Number.isFinite(amount)||amount<=0||amount>remaining){feePaymentMessage.textContent="Enter an amount greater than zero and no more than the remaining balance ₹"+remaining.toFixed(2)+".";return;}
          if(!date){feePaymentMessage.textContent="Select the payment date.";return;}
          const id="PAY-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
          const payment={id,chargeId,adm:charge.adm||charge.admissionNo,admissionNo:charge.admissionNo||charge.adm,month:charge.month||"",amount,date,mode:document.getElementById("mj-fee-mode").value,reference:document.getElementById("mj-fee-reference").value.trim(),receiptNo:"RCT-"+new Date().getFullYear()+"-"+Date.now()};
          feePaymentMessage.textContent="Saving payment to Firebase…";
          const button=document.getElementById("mj-fee-collect");button.disabled=true;
          try{
            await store.put("payments",id,payment);
            feePaymentMessage.textContent="Payment saved. Receipt is ready to print.";
            await loadFeeModule();
            const receipt=document.getElementById("mj-fee-receipt");
            receipt.innerHTML='<button type="button" class="action" id="mj-print-latest-receipt">Print fee receipt</button>';
            document.getElementById("mj-print-latest-receipt").addEventListener("click",()=>printFeeReceipt(id));
            document.getElementById("mj-fee-amount").value="";
            document.getElementById("mj-fee-reference").value="";
          }catch(error){feePaymentMessage.textContent="Payment could not be saved: "+error.message;}
          finally{button.disabled=false;}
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
        document.getElementById("mj-role-form").addEventListener("submit", async event => {
          event.preventDefault();
          const uid = document.getElementById("mj-role-uid").value.trim();
          const displayName = document.getElementById("mj-role-name").value.trim();
          const role = document.getElementById("mj-role-name-select").value;
          const admissionNo = document.getElementById("mj-role-admission").value.trim();
          const assignedClasses = document.getElementById("mj-role-classes").value.split(",").map(x=>x.trim()).filter(Boolean);
          const assignedSubjects = document.getElementById("mj-role-subjects").value.split(",").map(x=>x.trim()).filter(Boolean);
          const output = document.getElementById("mj-role-message");
          if (!uid || !displayName) { output.textContent = "UID and display name are required."; return; }
          if ((role === "parent" || role === "student") && !admissionNo) { output.textContent = "Admission number is required for parent/student accounts."; return; }
          if (role === "teacher" && (!assignedClasses.length || !assignedSubjects.length)) { output.textContent = "Assign at least one class and one subject to a teacher."; return; }
          output.textContent = "Saving role profile…";
          try {
            await setDoc(doc(db,"users",uid),{
              displayName,role,active:true,admissionNo:admissionNo || "",
              assignedClasses,assignedSubjects,updatedAt:serverTimestamp()
            },{merge:true});
            output.textContent = "Role profile saved and activated.";
            event.target.reset();
          } catch(error) { output.textContent = "Could not save role: "+error.message; }
        });
        document.getElementById("mj-dashboard-refresh").addEventListener("click", refreshDashboard);
        refreshDashboard();
        loadFeeModule();
        mountFeeManagement({ store, classes: feeClasses, onRefresh: loadFeeModule }).catch(error => {
          const message = document.getElementById("mj-fee-payment-message");
          if (message) message.textContent = "Fee module could not start: " + error.message;
        });
      } else {
        await mountRoleDashboard({db,user,profile,root,safeName,signOut:()=>signOut(auth)});
      }
      const logoutButton = document.getElementById("mj-logout");
      if (logoutButton) logoutButton.addEventListener("click", () => signOut(auth));
    } catch (error) {
      root.hidden = false;
      root.innerHTML = '<section class="mj-auth-card"><h2>Access not enabled</h2><p>' +
        String(error.message).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c])) +
        '</p></section>';
    }
  });
}