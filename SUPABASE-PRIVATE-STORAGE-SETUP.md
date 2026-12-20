# Supabase private storage setup

Project: `mj-school-storage`  
Project ref: `ufeeyshuydvyaltufmjz`  
Region: Mumbai (`ap-south-1`)

## Security status

This branch contains the initial private-storage gateway and bucket migration. It is **not production-ready or deployed**. The school app has not been switched away from Firebase Storage.

The gateway currently defaults to Director-only file writes/deletes and does not implement the Director-managed per-user permission matrix. It intentionally does not grant other roles access to student/staff files until that policy is implemented and reviewed. Do not loosen this default to make uploads work.

## Required one-time setup by project owner

1. Install Supabase CLI and authenticate locally.
2. Link this repository checkout to project ref `ufeeyshuydvyaltufmjz`.
3. Apply the migration:
   `supabase db push`
4. Set Edge Function secrets (never commit these):
   - `SUPABASE_URL=https://ufeeyshuydvyaltufmjz.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY` = the project's service-role secret key from Supabase API Keys.
5. Deploy:
   `supabase functions deploy school-file-gateway --no-verify-jwt`

Do not put the service-role key in browser code, GitHub source, Firebase, or a public GitHub Actions variable. The Edge Function verifies Firebase ID tokens itself.

## Current limitations that must be fixed before production

- The gateway role checks are deliberately conservative. It is not yet connected to the app's Director-managed per-user permission matrix, class assignments, student admission-number scoping, or document-specific authorization. Non-Director file operations are denied.
- The gateway currently accepts base64 uploads with a request size ceiling. A production implementation should use signed upload URLs / resumable uploads for larger files and enforce strict MIME/size/path rules server-side.
- The current app persists Firebase Storage download URLs in Firestore. The app must be updated to persist only `bucket` and `storagePath`, then request short-lived signed download URLs at display time. Never persist expiring signed URLs as permanent file URLs.
- Existing Firebase Storage files and Firestore references are not migrated or deleted. Old URLs must remain readable until a separately approved migration plan exists.
- Student draft uploads, student record uploads, school identity images/signatures, staff attendance photos, academic attachments and purchase bills all need individual integration and role tests.
- Supabase Free projects may pause after inactivity and have storage/egress quotas. Monitor usage and availability.
- No app UI or Firebase configuration has been changed in this branch yet.

## Required validation before merge

Use test accounts and sample files only. Verify upload, read, replacement and deletion permissions for Director, Principal, Vice Principal, Teacher and Student. Verify cross-student and cross-class access is denied. Verify files are private and all signed URLs expire. Verify Firebase Auth and Firestore remain unchanged. Do not merge until the above checks pass.
