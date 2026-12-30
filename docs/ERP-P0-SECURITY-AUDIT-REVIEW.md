# ERP P0 Security and Audit Review

**Repository:** `mj-international-school/mj-school-management`  
**Branch:** `fresh-app-rebuild`  
**Application:** `/erp/`  
**Reviewed baseline:** `c7970c9e890830bd341e5c3f39a30200901f8ea4`  
**Review date:** 30 December 2026  
**Scope:** Static review of the Firestore security rules, browser write/audit helpers and existing Firestore emulator tests. No application code, security rules, live data or authentication accounts were changed.

## Executive result

The existing Director profile-based access path and append-only audit protections provide a useful foundation. However, two P0 issues are confirmed:

1. A hard-coded Firebase Auth UID bypasses the active Director profile check and receives Director privileges directly in the rules.
2. The audit trail is not a reliable record of business changes: audit writes are best-effort, not atomic with the business write, and an active user can create a self-attributed audit entry without performing the claimed business operation.

These are material findings. The correct next step is to design and test a safe replacement before changing production rules or write paths. The fixed UID must not be removed until the current Director account and a tested replacement bootstrap path are confirmed.

## Finding 1 — Hard-coded Director UID bypass

**Severity:** P0 / critical access-control dependency

The rules define both `director()` and `schoolDirector()` so the Firebase Auth UID `RBOpftGUzKhH5LZZmZsFYQzCb9s2` is treated as Director independently of the Firestore user profile's active flag and role. The same UID is also treated as Director in the central permission resolver.

**Impact:** Anyone able to authenticate as that exact Firebase UID receives Director-level Firestore access even if the corresponding user profile is missing, inactive or no longer has the Director role. This may be an intentional bootstrap exception, but it is a standing privileged identity bypass.

**Current test coverage:** The emulator suite creates a profile-based Director account (`director-a`) and tests Director-only areas. It does not explicitly test the hard-coded UID exception, nor does it test that a profile-based Director who is deactivated loses Director access.

**Safe remediation plan:**
- Confirm with the school owner which live Firebase Auth account currently owns this UID; do not infer the owner from the UID.
- Verify that the intended Director has an active `users/{uid}` profile with `role: director`.
- Add emulator tests for the bootstrap UID, active profile Director, inactive Director, non-Director and missing-profile cases.
- Prepare a tested rollback and account recovery path.
- Only then remove the hard-coded bypass from all rule helpers and verify login, permission settings, attendance oversight, backups and Director-only modules.

**Production status:** Unchanged. No UID exception was removed.

## Finding 2 — Audit trail can be incomplete or misleading

**Severity:** P0 / high integrity risk

### 2.1 Audit failure is swallowed

`erp/app.js` implements `writeAuditLog()` with a try/catch that only writes a console warning. A business write can therefore complete while its audit event fails. Callers receive no durable indication that the audit entry is missing.

### 2.2 Business writes and audit writes are separate operations

The helper wrappers perform the business operation first and then call `auditWrite()`. The custom batch wrapper commits the business batch before writing audit records one by one. The transaction wrapper commits the business transaction before writing audit records. A network interruption or permission failure between those operations leaves a business change without its audit event.

Some code paths call the underlying Firebase SDK write methods directly, including direct batch and delete operations, and therefore do not pass through the same wrapper path. Storage file actions are separate Supabase gateway operations followed by a Firestore audit write, so they cannot currently be treated as atomic.

### 2.3 Firestore rules permit self-attributed fabricated events

The audit create rule checks that the caller is an active profile and that `actorUid` and `actorRole` match that caller. It does not verify that the named target record was actually created, updated, deleted or otherwise changed in the same atomic operation.

The existing emulator test demonstrates this: a Principal can create a `CREATE` audit entry naming a student record ID without creating that student record. The rules prevent the Principal from impersonating the Director, and prevent updates/deletes of audit entries by non-Directors, but they do not establish that the event accurately describes a real business mutation.

### 2.4 One audit action is rejected by the rules

The application calls `writeAuditLog("RESTORE_DELETED_RECORD", ...)` after restoring an archived record. The Firestore audit action allowlist does not include `RESTORE_DELETED_RECORD`. The resulting audit write is denied and then swallowed by the catch block. A successful restore can therefore have no corresponding audit event.

### 2.5 Director deletion/archive paths have split operations

Some Director permanent-delete paths write an archive snapshot, delete the source record and then write a separate audit event. These are not one atomic operation. A failure between steps can leave an archive without deletion, a deletion without the expected audit event, or an incomplete sequence. The user-facing flow may report an error after a partial change.

**Safe remediation plan:**
- Inventory every Firestore write path and classify it as single write, batch, transaction, direct SDK call, or external storage operation.
- For Firestore business changes, design a shared atomic write pattern that includes the business mutation and its audit record in the same Firestore batch/transaction wherever practical.
- Preserve original operation semantics, including merge options and transaction retry behavior.
- Add audit schema validation and constrain audit creation so users cannot create free-standing claims. A stronger design should validate target mutations using same-commit `getAfter()` checks or move privileged audit creation to a trusted server-side service if a permitted, cost-approved service is later selected.
- Add the missing restore action only as part of the tested audit redesign; do not treat an allowlist addition alone as a reliability fix.
- Handle Supabase file events as a separate cross-service audit problem; do not claim atomicity across Supabase and Firestore.
- Keep audit logs append-only for ordinary users and preserve Director-only review.

**Production status:** Unchanged. No write wrapper or audit rule was modified.

## Test plan before production changes

1. Bootstrap UID: exact privileged UID behavior; profile-based Director; inactive Director; missing profile; non-Director.
2. Audit authenticity: a Principal cannot create a fabricated event for a nonexistent or unchanged target; cannot claim another actor; cannot alter or delete an existing event.
3. Audit completeness: create, set, update, delete, batch, transaction, restore, archive and file operations each produce the expected event or an explicit failure outcome.
4. Failure injection: simulate audit permission/network failure and prove that the application does not silently report a fully audited success.
5. Regression: all existing attendance, proxy attendance, finance, backup, permissions and parent/student isolation emulator tests continue to pass.
6. Deployment: run the complete existing CI pipeline and verify live ERP assets. Do not test with real school records or alter live records during emulator validation.

## Decision and guardrails

- Do not remove the hard-coded Director UID before account ownership and recovery are confirmed.
- Do not simply change `writeAuditLog()` to throw: because the business write may already have committed, that could show a failure after a successful mutation and encourage duplicate retries.
- Do not claim that audit is tamper-proof or complete until all write paths are covered and emulator tests prove the design.
- Keep work limited to `/erp/`, `firestore.rules` and relevant tests. Preserve `schoolDataFresh2027`, existing accounts and legacy data.
- No paid service, public website change, legacy data migration or destructive action is authorized by this review.
