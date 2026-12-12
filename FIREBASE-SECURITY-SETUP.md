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

## Current integration status
The existing `index.html` is still a localStorage-based application. The current sign-in gate intentionally keeps the old localStorage screens locked. The app is not yet a completed cloud migration. Before school records can be used, the data reads/writes must be migrated to Firestore, existing records imported with verified admission numbers, and the deployed rules tested in the Firebase Rules Playground. Do not describe the old localStorage screens as cloud-secure.
