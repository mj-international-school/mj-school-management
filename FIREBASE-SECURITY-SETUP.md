# M.J. International School — Firebase security setup

## Files added
- `firebase-config.js`: Firebase web app identifiers; add the Web API key.
- `firebase-auth.js`: Firebase Email/Password sign-in and role-profile check.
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
- `accountant`
- `parent`
- `student`

Teacher profiles must include `assignedClasses` and `assignedSubjects` arrays, e.g. `["Class 2","Class 3"]` and `["Hindi","Hindi Grammar"]`.
Parent and student profiles must include `admissionNo` equal to the linked student admission number. Accountant profiles use `role: "accountant"`; they can collect payments but cannot read full student identity records or edit posted payments.

Parent/student accounts use Firebase Email/Password with a synthetic login email:
`ADMISSIONNUMBER@students.mj-school.local`
Create the account in Firebase Authentication first; then the Director assigns the UID and role in the school dashboard. Communicate the initial password privately and ask the user to change it after first sign-in.

## Important data model requirements
Each document in `students`, `classRoster`, `fees`, `charges`, `payments`, `attendance`, `homework`, `exams`, and `assessments` must contain `admissionNo` where applicable. Teacher dashboards read only the minimal `classRoster` documents, not the full confidential student file. Student documents must use the admission number as document ID and contain `className`. Teacher-created academic documents must also contain `className` and `subject`.

## Assign school roles

The Director signs in to the school dashboard and uses **Staff & Parent Account Roles** to assign an already-created Firebase Authentication UID. Teacher profiles require assigned classes and subjects; parent/student profiles require an admission number. Unassigned accounts see their UID on the pending-activation screen.

## Apply rules
Firebase Console → Firestore Database → Rules. Replace the rules with the complete contents of `firestore.rules`, then Publish.

## Current integration status
The existing `index.html` is still a localStorage-based application. The current sign-in gate intentionally keeps the old localStorage screens locked. The app is not yet a completed cloud migration. Before school records can be used, the data reads/writes must be migrated to Firestore, existing records imported with verified admission numbers, and the deployed rules tested in the Firebase Rules Playground. Do not describe the old localStorage screens as cloud-secure.
