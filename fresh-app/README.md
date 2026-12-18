# M.J. International School — Fresh App Rebuild

## Data boundary
- New school records use `schoolDataFresh2027/{module}/records/{recordId}`.
- No legacy records are copied or migrated into this namespace.
- The live app branch and its existing data are not changed by this rebuild.
- Firebase Authentication role profiles use `users/{uid}`.
- Firestore and Storage rules are not automatically published by GitHub Pages.

## Implemented in the rebuild branch
- Responsive Firebase email/password sign-in, a Hindi/English toggle for core navigation and form labels, and Director-managed account provisioning for staff and student logins. Student login IDs must exactly match an existing admission number, and the portal class is taken from that student record. Teacher class assignments must use exact class labels such as `Class 5`.
- Role profiles and a permission manager aligned with Firestore's default role matrix.
- One consolidated Teacher Workspace; student/parent portal views for own fee statement, attendance and published results.
- DDMMYYYY dates and HHMMSS time validation/display conventions.
- Shared records with stable identifiers for admissions, fee charges, discounts, receipts, stock items, stock movements and attendance.
- Automatic current-month fee generation on admin login (with duplicate protection), plus monthly, quarterly, half-yearly and annual fee generation; recurring transport charges and sibling discount grouping.
- Fixed/percentage discounts, sibling billing discounts, transport charges, student balances, daily/monthly/yearly collections, printable fee invoices and receipts, and WhatsApp due reminders.
- Staff attendance with camera photo capture and server timestamps, payroll drafts and Director approval, support-staff inclusion, advance recovery, duplicate-safe salary payments and printable salary slips.
- Inventory stock derived from opening balances and movements, multi-line invoice support, negative-stock prevention, separate cost/selling prices, GST and valuation fields, plus daily sales summaries.
- Published exam totals, percentages, class ranks, subject-wise marks and printable report cards.
- Additional custom fields and double confirmation for deletion.

## Verification and release status
This is still a work in progress and is not approved for production use. Automated GitHub Actions checks validate JavaScript syntax and run Firestore/Storage emulators. Firestore authorization tests cover student own-record isolation, teacher assigned-class scope, Principal/VP staff-attendance restrictions and Director access. These checks do not replace full browser end-to-end tests with real Firebase Authentication and Firestore accounts. The latest branch commit must pass CI, and the remaining role, workflow, security, mobile and bilingual UI tests must be completed before deployment. Do not deploy the rebuild or publish new security rules until those checks are complete.

## Run locally
Serve the repository root over HTTPS or localhost so ES modules and Firebase SDK imports can load, then open `/fresh-app/`.
