# Deployment readiness — M.J. International School

## Current decision

**Do not deploy this branch to the live school URL yet.** The current application shell in `index.html` still uses browser `localStorage` for its operational modules. The Firebase sign-in gate and Firestore store are an initial migration layer, not a completed conversion of the school application.

The project is being kept on the Firebase Spark (free) plan. No paid services, billing upgrade, Cloud Functions scheduler, or unattended background job is required for the current development phase.

## Verified in the repository

- Firebase web app configuration is present for project `mj-international-sch`.
- Email/password sign-in and role-profile checks are implemented in `firebase-auth.js`.
- A role-aware Firestore data-store wrapper exists in `firestore-data.js`, using `schoolData/{collectionName}/records/{recordId}` and constrained queries for limited roles.
- Firestore rules include a Director-only boundary for that canonical path and a deny-by-default catch-all.
- GitHub Actions checks JavaScript syntax and parses the Firebase deployment configuration.
- Monthly fee catch-up is initiated when the Director opens the app; it is not a server-side scheduled job.
- Fee generation now validates charge amounts, caps percentage discounts at 100%, caps fixed discounts at the tuition amount, and refuses to post inactive or invalid special fee heads.

## Additional safeguards added during the current development session

- A Director-only read-only migration audit reports eligible records, duplicate IDs, invalid rows, existing cloud IDs, and photo-bearing records.
- Legacy student, attendance, examination, discount, fee-structure, and invoice-counter data now have explicit ID and field mapping.
- Migration skips existing cloud records transactionally to prevent overwrites caused by concurrent writes.
- Embedded photo scans are excluded from Firestore document migration; originals remain in browser storage and require a separate protected-storage workflow.
- Firestore Emulator role tests cover Director, teacher, parent/student, accountant, unauthenticated, and unknown-collection access. The earlier run `49143995185` passed; expanded role tests for the current branch are running and must pass before the new rules can be treated as validated.

## Implemented in the current development branch

- Director: Firebase dashboard, student create/edit, fee structure, fee collection/receipt, custom fee heads, monthly fee generation, read-only migration audit, staff/parent role assignment, and a control to build a minimal teacher-safe class roster from existing cloud student records.
- Teacher: assigned-class roster only, attendance entry, homework assignment, and examination marks entry restricted to assigned classes and subjects.
- Parent/student: own student details, own invoices, payment history, outstanding balance, and examination results using admission-number-scoped queries.
- Accountant: fee invoice overview and new payment collection; cannot read full student identity records and cannot edit posted payment records.
- Principal/vice-principal: read-only overview of student, attendance, exam, homework, and invoice counts/records.
- The full confidential student file is separated from the minimal teacher class roster. The roster contains admission number, student name, class, section, and roll number only.
- Legacy fee records map `adm` to `admissionNo` so parent views can query both current and older records.

## Not yet verified or complete

1. The legacy operational modules in `index.html` still use browser storage and have not all been migrated to Firestore. The current Firebase dashboard is a cloud-connected subset, not a full conversion of every old module.
2. Existing records have not been backed up, reconciled, imported, and verified against the school’s authoritative registers. The roster rebuild is additive but has not been run against production data.
3. Expanded Firestore rules emulator tests for the new roles are running; they must pass before the rules can be considered validated. Live project rules have not been deployed or tested.
4. Principal/vice-principal concession approvals, teacher leave/teacher attendance, full report cards, messaging, and remaining legacy modules are not yet migrated to cloud workflows.
5. Staff and parent Firebase Authentication accounts must be created first; the Director then assigns each UID a role, admission number, and assigned classes/subjects in the dashboard.
6. Fee invoice creation uses a Firestore transaction with create-if-absent semantics, but duplicate prevention still needs emulator/integration testing under concurrent writes.
7. End-to-end tests on Android and desktop browsers have not been completed.
8. Firebase Hosting and Firestore rules have not been deployed from this repository. The Firebase deployment integration must be connected before live deployment can be performed.

## Required release gates

- [ ] Migrate every remaining production module to Firestore; do not silently fall back to local-only storage.
- [ ] Add a tested, reversible data-import procedure with a backup and reconciliation report.
- [ ] Add Firestore emulator/rules tests for allowed and denied access by each role.
- [ ] Test the atomic fee invoice creation and duplicate prevention with the Firestore emulator or a controlled test project.
- [ ] Test login, password reset, fees, payments, attendance, exams, and reports on Android and desktop.
- [ ] Confirm the school’s data backup and account-recovery process.
- [ ] Review the exact Hosting output and security rules before any production deployment.
- [ ] Obtain the Director’s explicit approval for the production deployment.

## Spark-plan operating approach

Keep monthly fee catch-up on Director sign-in/manual action during this phase. A server-side scheduled job is intentionally out of scope because it would require a paid-plan upgrade. Do not enable billing or paid products without the Director’s explicit approval.

## Release principle

A successful GitHub syntax check is not proof that the application is production-ready. Only mark the app launched after the release gates above are completed and the deployed app has been verified against the real school workflows.
