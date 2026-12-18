# M.J. International School — Firebase security setup

## Files added
- `firebase-config.js`: Firebase web app identifiers; add the Web API key.
- `firebase-auth.js`: Firebase Email/Password sign-in, Director role check, first-login local-record migration, and cloud bootstrap.
- `firestore-data.js`: Director-only Firestore data access for the nested `schoolData/{collection}/records/{recordId}` path.
- `index.html`: the existing school modules now use a local cache backed by Firestore saves.
- `firestore.rules`: server-side role rules for users, students, fees, attendance, homework and assessments.

## Firebase project
Project ID: `mj-international-sch`  
Region already selected: `asia-south1`

## Required Firestore document model
Create `users/{firebaseAuthUid}` for every staff/student account. Example Director profile:

```json
{
  "displayName": "School Director",
  "role": "director",
  "active": true,
  "assignedClasses": [],
  "assignedSubjects": []
}
```

The existing Director Firebase Auth account is recognised by the security rules and the sign-in module will create its Director profile document automatically on first successful sign-in. Do not create a different Director identity.

Role values:
- `director`
- `principal`
- `vice_principal`
- `teacher`
- `student`

Teacher profiles must include `assignedClasses` and `assignedSubjects` arrays, e.g. `["Class 2","Class 3"]` and `["Hindi","Hindi Grammar"]`.
Student profiles must include `admissionNo` equal to their student document ID.

Student accounts use Firebase Email/Password with a synthetic login email:
`ADMISSIONNUMBER@students.mj-school.local`
The account must be created by the Director and the initial password communicated privately to the parent/student, then changed after first sign-in.

## Important data model requirements
Each document in `students`, `fees`, `attendance`, `homework`, and `assessments` must contain `admissionNo` where applicable. Student documents must use the admission number as document ID and contain `className`. Teacher-created academic documents must also contain `className` and `subject`.

## Apply rules
Firebase Console → Firestore Database → Rules. Replace the rules with the complete contents of `firestore.rules`, then Publish.

## Shared school input options (18 December 2026)
The application stores Director-managed dropdown options and custom form-field definitions at `schoolData/schoolSettings/records/inputOptions`. Teacher and student roles have read-only access to `schoolSettings` so the same classes, sections, academic sessions and other shared input options can load consistently in their portals. Only the Director can create, edit or delete these settings. Publish the latest `firestore.rules` from this repository in Firebase Console before relying on the shared input lists in teacher/student portals. GitHub Pages deployment does not publish Firestore rules.

## Examination module access (17 December 2026)
The examination module stores plans, question-paper records, assessment schemes, marks and report-card details under `schoolData/{module}/records/{recordId}`.

- Director, Principal, Vice Principal and Teachers have the same examination read/write permissions in the rules source.
- Student accounts are intended to read only their own published `examMarks` and their own `examReportDetails`. The app filters these queries by the signed-in profile's `admissionNo`; Firestore rules independently check the same admission number.
- The saved subject scheme includes external maximum, internal maximum and a configurable subject pass percentage. Marks entry calculates the total and pass outcome from that scheme. Bulk entry checks the combined scheme maximum and pass threshold.
- Attendance and remarks are saved in `examReportDetails` and reused when printing the four-page report card. Attendance can be prefilled from the student's saved attendance register.
- Parent login/linkage is not implemented: the current role model has no parent role or verified parent-to-student relationship. Do not create parent access by relying on a client-side filter.

## Apply rules before student testing
Firebase Console → Firestore Database → Rules. Replace the rules with the complete contents of `firestore.rules`, review the diff, then Publish. GitHub Pages deployment does not publish Firestore rules. Until the updated rules are published, student result access must be treated as unverified and must not be used for live student data.

Other limitations:
- Student/parent photographs and identity-document uploads need Firebase Storage rules and integration; do not treat these as covered by the examination rules.
- The browser cache is retained for application compatibility. This does not prove every data type or upload has been migrated.
- The per-role/per-user permission matrix now also has server-side Firestore checks for explicit view/add/edit/delete denials. Teacher reads are scoped to assigned classes; teacher writes are scoped to assigned classes and subjects; student academic reads are scoped to the student's class or own admission number. These controls take effect only after the latest `firestore.rules` is published in Firebase Console. Test each role with sample accounts before live use.
- Test with non-production/sample records first. Confirm saves, edits, published-result isolation and report-card printing before entering live student data.

## Canonical Firestore access hardening (18 December 2026)

The root-level legacy access rules for `students`, `attendance`, `fees`, `payments`, `teachers`, payroll-related collections and other operational collections have been removed. Firestore combines overlapping `match` grants with OR logic; a restrictive nested rule cannot cancel a permissive root-level grant. The application uses the canonical `schoolData/{collection}/records/{recordId}` path, so operational client access is now governed by the canonical role and permission checks only.

**Existing root-level legacy documents have not been deleted, migrated, or modified.** They remain in Firestore but are not accessible through the app's client rules. Do not delete or migrate those records as part of publishing these rules. Publish the complete updated `firestore.rules` in Firebase Console after reviewing it, then test with separate Director, Principal, Vice Principal, Teacher and Student accounts. GitHub Pages deployment does not publish Firestore rules.

## Staff attendance, payroll and permission-control hardening (18 December 2026)

The updated `firestore.rules` source restricts these collections to the Director:
- `rolePermissions`
- `payrollRecords`
- `staffPayments`
- `staffPolicyRules`
- `staffPolicyAudit`

Principal and Vice Principal access to other school modules is retained. Publish the complete updated `firestore.rules` in Firebase Console before relying on these restrictions. GitHub Pages deployment does not publish Firestore rules.

The staff workbench now saves attendance, teaching-day/session entries, advances, salary payments and policy rules to the nested `schoolData/{collection}/records/{recordId}` collections. Monthly payroll is stored as a Director-approved snapshot; salary disbursement requires an approved snapshot.

### Staff attendance photo storage

The staff attendance camera controls upload images to Firebase Storage under `schoolSettings/staffAttendance/{staffId}/{date}/...`. Firestore rules do not secure Firebase Storage. Add and publish Storage rules that restrict uploads and photo reads to authorized school accounts before using real staff photos. A successful GitHub Pages build does not verify Storage permissions or photo upload.
