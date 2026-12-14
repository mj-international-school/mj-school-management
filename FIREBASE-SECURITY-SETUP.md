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

## Current integration status (14 December 2026)
The Director sign-in now opens the existing school application only after loading the configured Firestore collections. On the first Director sign-in, each matching browser collection is imported only when its cloud collection is empty; existing cloud collections are not overwritten by the browser copy. The app then loads cloud records into its local working cache. App save operations write the changed collection to the Director-only nested Firestore path. Fee structure and number counters are stored in `schoolSettings`.

Important limitations before live school use:
- The rules in this repository are source files; they are NOT automatically published to Firebase. The project owner must publish the complete `firestore.rules` contents in Firebase Console → Firestore Database → Rules.
- The first cloud bridge is Director-only. Principal, Vice Principal, Teacher and Student portal permissions are not yet enabled in the application.
- Student/parent photographs and identity-document uploads need Firebase Storage integration and should not be treated as cloud-backed by this first bridge.
- The browser cache is retained for application compatibility. Do not use this as proof that every data type or upload has been fully migrated.
- Test with non-production/sample records first. Confirm that cloud saves, edits, deletions, reports and receipts work before entering live student data.
