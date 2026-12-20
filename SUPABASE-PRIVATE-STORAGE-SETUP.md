# Supabase private storage setup

Project: `mj-school-storage`  
Project ref: `ufeeyshuydvyaltufmjz`  
Region: Mumbai (`ap-south-1`)

## Current status

The private `school-private-files` bucket has already been created with public access disabled. The `school-file-gateway` Edge Function has already been deployed, and the required Edge Function secrets have already been configured. Requests with no token and with an invalid bearer token were tested and correctly returned HTTP 401. Do not repeat the setup or redeploy the gateway just to complete this integration.

The fresh ERP's staff-attendance photo upload now calls the deployed gateway using the signed-in user's Firebase ID token. New uploads save the private bucket name and object path in Firestore rather than a permanent public/download URL. No legacy files or Firestore references have been migrated, modified or deleted.

The gateway uses one private bucket: `school-private-files`. It verifies Firebase ID tokens and reads school user/permission records from Firestore using a read-only service account. It then uses a server-side Supabase secret key for Storage operations.

## Existing Edge Function secrets

These secrets were already configured in Supabase Edge Function Secrets (values must never be committed or repeated here):

- `SUPABASE_URL=https://ufeeyshuydvyaltufmjz.supabase.co`
- `SUPABASE_SECRET_KEYS` = JSON object containing the project's default secret key under the `default` key, for example `{"default":"<secret-key>"}`
- `FIREBASE_SERVICE_ACCOUNT_JSON` = the service-account JSON string for the read-only Firestore permission reader.

The gateway currently reads `SUPABASE_SECRET_KEYS.default`; it does not read `SUPABASE_SERVICE_ROLE_KEY`. Never expose the Supabase secret key or Firebase private key in browser code, GitHub source, or client-visible logs.

## Bucket migration

The private `school-private-files` bucket already exists and is private. The migration file is retained as reproducible project configuration; do not rerun it unnecessarily. It does not create client Storage policies.

## Security and integration limitations

- Staff-attendance photo uploads in `fresh-app/app.js` now use the deployed Supabase gateway. Other file workflows have not yet been switched.
- Existing Firebase Storage files and Firestore references remain untouched. Legacy Firebase URLs must remain readable.
- Academic attachment permissions are read from the Director-managed role-permission document. Their exact runtime behavior still needs tests against real test accounts.
- Staff attendance checks depend on the Firestore staff-record path and field names; those assumptions need runtime verification.
- School identity artwork writes are Director-only. Student draft, student record and purchase-bill paths are not enabled by this gateway.
- Upload uses `upsert: false`; replacing an existing object is not currently supported. This needs an explicit safe replacement design before app integration.
- Signed download URLs expire after five minutes. Staff-attendance records store bucket/path references. The UI must request a fresh signed URL through the gateway whenever a photo needs to be displayed; it must not store expiring signed URLs as permanent file URLs.
- No cross-student or cross-class document authorization has been implemented for student/staff files.
- Supabase Free projects have storage, egress and inactivity limits. No paid plan or billing upgrade is authorized.

## Deployment and verification

Already completed: bucket creation (private), Edge Function deployment, secret configuration, and unauthenticated/invalid-token rejection tests (HTTP 401).

Remaining validation: use real school test accounts to verify authenticated staff-attendance upload, permitted download, Director-only deletion, denied access for unrelated roles, signed URL expiry, and private object visibility. The app's upload integration is now in place, but authenticated end-to-end tests have not yet been reported as passed. Do not claim those tests are complete until run against real signed-in accounts. No paid plan or billing upgrade is authorized.


## Fresh ERP reconciliation note

The fresh ERP continues to use Firebase Authentication and Firestore under `schoolDataFresh2027`; Supabase is used for private file storage. Staff attendance upload wiring now targets the deployed gateway. The student admission form and public school website are unchanged, and no legacy data has been migrated or deleted.
