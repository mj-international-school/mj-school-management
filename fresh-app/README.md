# M.J. International School — Fresh App

This is a separate rebuild workspace. The previous application files and all existing Firestore records are left untouched.

## Data boundary
- New school records are written only under `schoolDataFresh2027/{module}/records/{recordId}`.
- No legacy data is imported, copied, migrated, or deleted.
- Firebase Authentication user profiles remain at `users/{uid}`; this is account/role metadata, not legacy school transaction data.
- Firestore and Storage rules are not automatically published by GitHub Pages.

## Current foundation
- Responsive web interface for mobile and desktop.
- Firebase email/password sign-in and role-profile check.
- Consolidated Teacher Workspace.
- Shared collection-backed record views for initial student, attendance, fees, exams, staff/payroll, inventory and school setup modules.
- DDMMYYYY input and display convention; HHMMSS clock convention.
- Additional custom field definitions are planned for the next implementation pass.

## Important status
This is the first rebuild foundation, not a completed production school ERP. Fee reconciliation, payroll calculations, attendance deduction rules, permission matrix enforcement, parent/student workflows, report-card printing, inventory valuation, audit history and automated tests still require implementation and verification before live use.

## Run
Serve the repository root over HTTPS or localhost so ES modules and Firebase SDK can load. Open `/fresh-app/`. Do not publish live student records until the full role/rules test suite passes.
