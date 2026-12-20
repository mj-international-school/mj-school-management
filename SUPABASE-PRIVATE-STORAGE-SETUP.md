# Supabase private storage setup

Project: `mj-school-storage`  
Project ref: `ufeeyshuydvyaltufmjz`  
Region: Mumbai (`ap-south-1`)

## Current status

The feature branch contains a Deno-validated gateway source file and a private bucket migration. The gateway source is staged on the fresh ERP reconciliation branch. It is **not deployed**, and the school app has **not** been switched from Firebase Storage. No legacy files or Firestore references have been migrated, modified or deleted.

The gateway uses one private bucket: `school-private-files`. It verifies Firebase ID tokens and reads school user/permission records from Firestore using a read-only service account. It then uses a server-side Supabase secret key for Storage operations.

## Required Edge Function secrets

Configure these in Supabase Edge Function Secrets (values must never be committed):

- `SUPABASE_URL=https://ufeeyshuydvyaltufmjz.supabase.co`
- `SUPABASE_SECRET_KEYS` = JSON object containing the project's default secret key under the `default` key, for example `{"default":"<secret-key>"}`
- `FIREBASE_SERVICE_ACCOUNT_JSON` = the service-account JSON string for the read-only Firestore permission reader.

The gateway currently reads `SUPABASE_SECRET_KEYS.default`; it does not read `SUPABASE_SERVICE_ROLE_KEY`. Never expose the Supabase secret key or Firebase private key in browser code, GitHub source, or client-visible logs.

## Bucket migration

The migration creates or updates only the private `school-private-files` bucket with a 50 MiB file-size limit. It does not create client Storage policies. Do not apply the migration to production until the function and permissions have passed runtime tests.

## Security and integration limitations

- The app still uses Firebase Storage. No application file operation has been switched to Supabase.
- Existing Firebase Storage files and Firestore references remain untouched. Legacy Firebase URLs must remain readable.
- Academic attachment permissions are read from the Director-managed role-permission document. Their exact runtime behavior still needs tests against real test accounts.
- Staff attendance checks depend on the Firestore staff-record path and field names; those assumptions need runtime verification.
- School identity artwork writes are Director-only. Student draft, student record and purchase-bill paths are not enabled by this gateway.
- Upload uses `upsert: false`; replacing an existing object is not currently supported. This needs an explicit safe replacement design before app integration.
- Signed download URLs expire after five minutes. The app must store bucket/path references and request a fresh signed URL when needed; it must not store expiring signed URLs as permanent file URLs.
- No cross-student or cross-class document authorization has been implemented for student/staff files.
- Supabase Free projects have storage, egress and inactivity limits. No paid plan or billing upgrade is authorized.

## Deployment and verification

Before deployment, validate the exact secret configuration and Firestore document paths. Then deploy only to the Supabase project, not the live school app. Use test accounts and sample files to verify authentication, upload, download, deletion, denied access, expiry and object privacy. Do not deploy the gateway or change the app's Firebase Storage integration until all relevant tests pass.


## Fresh ERP reconciliation note

This integration is being carried onto `fresh-app-rebuild` as a separate, isolated storage gateway. The current fresh ERP still uses Firebase Authentication and Firestore under `schoolDataFresh2027`; its existing Firebase Storage imports remain unchanged in this staging step. No legacy files, records, admission-form fields, or public school website content are modified. Application-level upload/download wiring is intentionally deferred until the gateway's Firebase project identity, Firestore permission schema, staff-attendance paths, secrets, and runtime behavior are verified against the current fresh ERP.
