# M.J. International School — Firebase security setup

## Files added
- `firebase-config.js`: Firebase web app identifiers; add the Web API key.
- `firebase-auth.js`: Firebase Email/Password sign-in, Director role check, first-login local-record migration, and cloud bootstrap.
- `firestore-data.js`: Director-only Firestore data access for the nested `schoolDataFresh2027/{collection}/records/{recordId}` path.
- `index.html`: the existing school modules now use a local cache backed by Firestore saves.
- `firestore.rules`: canonical server-side role, permission, student, academic, staff and attendance rules.
- `storage.rules`: server-side image upload/read restrictions for school identity artwork and staff attendance selfies.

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
The application stores Director-managed dropdown options and custom form-field definitions at `schoolDataFresh2027/schoolSettings/records/inputOptions`. Teacher and student roles have read-only access to `schoolSettings` so the same classes, sections, academic sessions and other shared input options can load consistently in their portals. Only the Director can create, edit or delete these settings. Publish the latest `firestore.rules` from this repository in Firebase Console before relying on the shared input lists in teacher/student portals. GitHub Pages deployment does not publish Firestore rules.

## Examination module access (17 December 2026)
The examination module stores plans, question-paper records, assessment schemes, marks and report-card details under `schoolDataFresh2027/{module}/records/{recordId}`.

- Director, Principal, Vice Principal and Teachers have the same examination read/write permissions in the rules source.
- Student accounts are intended to read only their own published `examMarks` and their own `examReportDetails`. The app filters these queries by the signed-in profile's `admissionNo`; Firestore rules independently check the same admission number.
- The saved subject scheme includes external maximum, internal maximum and a configurable subject pass percentage. Marks entry calculates the total and pass outcome from that scheme. Bulk entry checks the combined scheme maximum and pass threshold.
- Attendance and remarks are saved in `examReportDetails` and reused when printing the four-page report card. Attendance can be prefilled from the student's saved attendance register.
- Parent login/linkage is not implemented: the current role model has no parent role or verified parent-to-student relationship. Do not create parent access by relying on a client-side filter.

## Apply rules before student testing
Firebase Console → Firestore Database → Rules. Replace the rules with the complete contents of `firestore.rules`, review the diff, then Publish. GitHub Pages deployment does not publish Firestore rules. Until the updated rules are published, student result access must be treated as unverified and must not be used for live student data.

Other limitations:
- Student/parent photographs and identity-document uploads are not yet integrated into a complete Storage workflow. The new Storage rules cover school logo/signature artwork and staff attendance selfies only.
- The browser cache is retained for application compatibility. This does not prove every data type or upload has been migrated.
- The per-role/per-user permission matrix now also has server-side Firestore checks for explicit view/add/edit/delete denials. Teacher reads are scoped to assigned classes; teacher writes are scoped to assigned classes and subjects; student academic reads are scoped to the student's class or own admission number. These controls take effect only after the latest `firestore.rules` is published in Firebase Console. Test each role with sample accounts before live use.
- Test with non-production/sample records first. Confirm saves, edits, published-result isolation and report-card printing before entering live student data.

## Canonical Firestore access hardening (18 December 2026)

The root-level legacy access rules for `students`, `attendance`, `fees`, `payments`, `teachers`, payroll-related collections and other operational collections have been removed. Firestore combines overlapping `match` grants with OR logic; a restrictive nested rule cannot cancel a permissive root-level grant. The application uses the canonical `schoolDataFresh2027/{collection}/records/{recordId}` path, so operational client access is now governed by the canonical role and permission checks only.

**Existing root-level legacy documents have not been deleted, migrated, or modified.** They remain in Firestore but are not accessible through the app's client rules. Do not delete or migrate those records as part of publishing these rules. Publish the complete updated `firestore.rules` in Firebase Console after reviewing it, then test with separate Director, Principal, Vice Principal, Teacher and Student accounts. GitHub Pages deployment does not publish Firestore rules.

## Director-controlled role permissions (19 December 2026)

The fresh ERP permission matrix is deny-by-default for Principal, Vice Principal, Teacher and Student roles. The Director must explicitly grant View, Add, Edit and Delete access for each available workspace. Per-user boolean overrides take precedence over the saved role setting. The Director retains unrestricted access; the Permission Manager and account-administration controls remain Director-only.

Firestore rules enforce the same permission matrix on the server, not only in the interface. Teacher and student reads remain scoped to assigned classes, their own records, published results or their own submissions as applicable. Principal and Vice Principal reads and writes also require explicit grants. Payroll and staff workspaces can be granted by the Director rather than being permanently hard-coded as Director-only.

The Permission Manager stores its matrix at `schoolDataFresh2027/rolePermissions/records/settings`. Do not grant permissions until the intended role workflow has been reviewed. Parent accounts are not a separate supported role in this build.

**Important:** GitHub commits do not publish Firebase rules. Before live use, review and publish the complete `firestore.rules` and `storage.rules` in Firebase Console. Then test separate sample accounts for all five roles and confirm denied operations fail. Do not use live student data for the first test.

### Staff attendance photo storage and access

The staff attendance camera controls upload images under `schoolSettings/staffAttendance/{staffId}/{date}/{kind}/...`.

The new `storage.rules` file applies these controls:
- Director can read, upload, replace and delete all school identity images and attendance selfies.
- Principal and Vice Principal can read staff attendance photos and upload photos only for staff records that are not categorized as Principal or Vice Principal. The Director alone records Principal and Vice Principal attendance.
- A teacher can read and upload only the teacher's own attendance photos, after the staff record is linked to the signed-in Firebase UID (staff document ID, `userId`, `uid`, `authUid`, or matching account email).
- Attendance images must be PNG, JPEG or WEBP and smaller than 5 MB.
- Active school accounts can read school logo/signature artwork. Only the Director can create, replace or delete that artwork.
- All other Storage paths are denied by default.

Publish the complete contents of `storage.rules` in Firebase Console → Storage → Rules. The repository's `firebase.json` also points Firebase CLI deployments to this file and configures the Storage emulator. Firestore and Storage rules were both successfully validated in the development-branch emulator workflow. This does not publish the rules to the production Firebase project.

### Attendance record security

Teacher check-in/check-out records use the stable `staffId-date` document ID. Teachers can create their own check-in and append a check-out to that same record; they cannot change another staff member's record, alter its employee/date identity, or delete it. Manager-created attendance rows also store the teacher's linked UID so the teacher can securely view their own entry.

Principal and Vice Principal can mark other employees' attendance, but cannot mark or modify a Principal or Vice Principal record. Those records are Director-only. Existing attendance documents are not deleted or rewritten by these rule changes.


## Fresh school database (2027)
The application now uses the isolated Firestore namespace `schoolDataFresh2027/{collection}/records/{recordId}`.
This namespace is intentionally separate from all older school data paths. No legacy records are migrated or copied. The older data remains untouched. Start with new school settings, roles, students, staff, fee structures, balances, inventory and academic records in the fresh namespace. Publish the Firestore and Storage rules in this repository before using the fresh app.
