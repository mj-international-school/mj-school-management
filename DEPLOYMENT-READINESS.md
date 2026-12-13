# Deployment readiness — M.J. International School

## Current decision

**Do not deploy this branch to the live school URL yet.** The current application shell in `index.html` still uses browser `localStorage` for its operational modules. The Firebase sign-in gate and Firestore store are an initial migration layer, not a completed conversion of the school application.

The project is being kept on the Firebase Spark (free) plan. No paid services, billing upgrade, Cloud Functions scheduler, or unattended background job is required for the current development phase.

## Verified in the repository

- Firebase web app configuration is present for project `mj-international-sch`.
- Email/password sign-in and role-profile checks are implemented in `firebase-auth.js`.
- A Director-only Firestore data-store wrapper exists in `firestore-data.js`, using `schoolData/{collectionName}/records/{recordId}`.
- Firestore rules include a Director-only boundary for that canonical path and a deny-by-default catch-all.
- GitHub Actions checks JavaScript syntax and parses the Firebase deployment configuration.
- Monthly fee catch-up is initiated when the Director opens the app; it is not a server-side scheduled job.
- Fee generation now validates charge amounts, caps percentage discounts at 100%, caps fixed discounts at the tuition amount, and refuses to post inactive or invalid special fee heads.

## Additional safeguards added during the current development session

- A Director-only read-only migration audit reports eligible records, duplicate IDs, invalid rows, existing cloud IDs, and photo-bearing records.
- Legacy student, attendance, examination, discount, fee-structure, and invoice-counter data now have explicit ID and field mapping.
- Migration skips existing cloud records transactionally to prevent overwrites caused by concurrent writes.
- Embedded photo scans are excluded from Firestore document migration; originals remain in browser storage and require a separate protected-storage workflow.
- Firestore Emulator role tests have been added to CI for Director, teacher, parent/student, unauthenticated, and unknown-collection access. Latest run `49143995185` on commit `7be10943be5083d49a9c90bcb9166e32cfbde985` completed successfully, including the Firestore security-rules emulator tests. This validates the tested rule cases, not every production workflow.

## Not yet verified or complete

1. The main dashboard and its modules have not been migrated from browser storage to the canonical Firestore store.
2. Existing records have not been backed up, reconciled, imported, and verified against the school’s authoritative registers.
3. Firestore rules passed the current CI emulator suite, but have not been exercised against every production role, query shape, and operation in the deployed project.
4. Principal, vice-principal, teacher, accountant, student, and parent workflows are not fully implemented and tested. The current canonical store is Director-only.
5. Fee invoice creation now uses a Firestore transaction with create-if-absent semantics to prevent two Director sessions from creating the same invoice ID. This has code-level protection but still needs emulator/integration testing.
6. End-to-end tests on Android and desktop browsers have not been completed.
7. Firebase Hosting and Firestore rules have not been deployed from this repository.

## Required release gates

- [ ] Migrate every production module to Firestore; do not silently fall back to local-only storage.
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
