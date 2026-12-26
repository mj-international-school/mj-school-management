# M.J. International School ERP — Product Roadmap

**Application scope:** Existing `/erp/` application only  
**Working branch:** `fresh-app-rebuild`  
**Roadmap status:** Approved direction; foundational implementation has begun. See the implementation status below.

## Confirmed product decisions

1. **Parent portal: both Android app and web portal.**
   - Build a responsive parent web portal first on the existing ERP architecture.
   - Plan an Android parent app that uses the same authenticated backend and permission-safe APIs.
   - Parent access is limited to the linked child or children and explicitly released school information.

2. **Offline capability: yes.**
   - Support selected essential workflows when connectivity is unavailable.
   - Initial candidates: attendance capture, draft admission/application work, and selected operational forms.
   - Clearly show offline/online status, pending sync count, last successful sync, and per-record sync result.
   - Queue writes locally and synchronize when connectivity returns.
   - Use stable operation IDs, duplicate-write protection, timestamps/version checks, and conflict review. Never silently overwrite a newer server record.
   - Do not cache sensitive Aadhaar, PAN, bank, or private document contents in an unprotected offline store. Offline access to sensitive records must be disabled unless a separately reviewed secure design is approved.
   - Explain that offline changes are pending until server sync succeeds; do not present them as centrally saved beforehand.

3. **Approval system: configurable.**
   - Director can configure approval workflows independently by module and transaction type.
   - Configuration should support approver role/user, amount or risk thresholds, one-step or multi-step approval, optional/rejected/returned states, and effective dates where appropriate.
   - Record requester, approver, timestamps, decision, reason, and before/after values in an audit trail.
   - Approved/posted transactions should not be silently edited; use controlled reversal or correction entries.
   - Existing role permissions remain authoritative. Approval workflow does not grant a user permission they otherwise lack.

## Delivery roadmap

### Phase 0 — Foundation and safeguards
- Preserve existing ERP modules, records, Firebase project, and the `schoolDataFresh2027` data namespace.
- Keep development within `/erp/`; do not alter the public school website or legacy data.
- Maintain the existing free-tier constraint; no paid service, billing upgrade, or paid integration without explicit approval.
- Add regression checks for login, permissions, navigation, fee, payroll, inventory, accounts, student/staff records, and A4 printing.
- Document data ownership, access boundaries, backup and restore procedures.

### Phase 1 — Configurable approvals
- Add Director-controlled approval configuration.
- Start with expense/payment vouchers, purchase requests/orders, payroll release, fee adjustments/refunds, and stock adjustments.
- Add approval inbox, pending counters, comments/reasons, delegation policy, and immutable decision history.
- Test unauthorized approval, self-approval rules, threshold boundaries, duplicate submissions, and edits after approval.

### Phase 2 — Parent web portal
- Secure parent sign-in and child-to-parent linkage.
- Parent dashboard, attendance, fee ledger/receipts/dues, homework, timetable, notices, examination results and released report cards.
- Parent leave requests and communication history.
- Ensure one parent can view only their linked children; test sibling access and revoked links.

### Phase 3 — Offline-first essential workflows
- Start with a limited, explicitly approved set of workflows.
- Add local pending queue, sync status, retry, duplicate protection and conflict resolution.
- Test airplane mode, app/browser restart, expired login, multiple devices, interrupted sync and simultaneous edits.
- Expand offline scope only after security and data-integrity tests pass.

### Phase 4 — Android parent app
- Build an Android client after the parent web portal and shared authentication/API contract are stable.
- Reuse backend permissions and data rules; do not create a separate parent data source.
- Add push notifications only where a compliant, free-tier-compatible option is available and approved.
- Keep web portal functionality available if the Android app is not installed.

### Phase 5 — School intelligence and operational improvements
- Director control centre and configurable dashboards.
- Financial reconciliation, bank matching, budget monitoring and audit reports.
- Academic analytics, weak-student identification and teacher/class performance views.
- Enquiry CRM, visitor register, asset maintenance and purchase workflow.
- Transport and communication improvements.

## Release gates

A feature is not considered complete merely because its menu or screen exists. Each release must pass:
- Role and data-isolation tests.
- Mobile and desktop layout checks.
- Online, offline and sync tests where applicable.
- Duplicate, retry and conflict tests.
- Print/export checks for applicable reports.
- Regression checks against existing fee, payroll, inventory and accounts calculations.
- Verification that no legacy records or public website content were changed.

## Explicit approval boundaries

The following continue to require the Director's explicit approval:
- Any paid service, paid API, or Firebase billing upgrade.
- Changes to the public/open school website.
- Deletion or migration of legacy records.
- Changes to the admission form or its established fields.
- Any offline storage of sensitive identity, bank, or private document data beyond the safeguards above.



## Implementation status (21 December 2026)

| Area | Implemented in the development branch | Still required before production use |
|---|---|---|
| Approvals | Approval policy configuration, amount bands, approver roles, request inbox, decisions, reason capture, and staged approval history. | Connect approval gates to each real expense, purchase, payroll, fee-refund/adjustment and stock-adjustment save/post action. Add transaction-specific reversal/locking and complete end-to-end tests. |
| Parent web portal | Responsive parent sign-in page and read-only dashboard for linked-student attendance, fee ledger, receipts, published results and published homework. Parent read rules are admission-number scoped. | Provision and verify parent Firebase accounts and links; validate actual production record fields and indexes; test every role and child-isolation path against the deployed rules. |
| Offline | Installable ERP shell, offline fallback page, IndexedDB queue with sensitive-data rejection, online status indicator, and queued approval-request submission/retry. | Extend to attendance and approved operational drafts; handle reload/offline identity state, conflict review and device-level security; complete airplane-mode, multi-device and interruption tests. |
| Android parent app | Shared backend and responsive web portal foundation. | Native Android parent client, packaging, device testing and release process. No Android parent APK is claimed as complete. |
| Analytics and other improvements | Roadmap defined. | Build and test each module in later phases. |

**Important implementation boundaries:** The approval inbox currently records decisions but does not automatically stop or post the underlying business transaction. Staff must not treat an approval request as a completed expense, payment, payroll release, fee adjustment or stock movement. The parent portal requires an existing active Firebase Auth account whose users/{uid} profile has role parent, a valid admissionNo, and the class/section values required for academic access. No parent accounts or links are created automatically. The offline queue is currently limited to non-sensitive approval-request drafts and does not make all ERP screens work offline.

A feature is production-ready only after the release gates above pass and the required Firebase rules are deployed and verified.


### Additional approved finance and transport scope

- Cash and bank balances from opening account balances and posted cashbook movements; manual cashbook entries and double-sided internal transfers.
- Configurable unusual-transaction indicators for high-value transactions, large cash outflows and repeated identical entries. Alerts are review prompts, not fraud determinations.
- Transport records for routes/stops, vehicles, drivers and attendants, route-wise student assignments, transport fee receipts through the existing fee receipt ledger, and vehicle maintenance/insurance reminders.
- GPS tracking is explicitly future/optional and is not enabled or connected. No paid GPS provider or service is activated.


## Additional finance and inventory additions (21 Dec 2026)
- Added a manual bank reconciliation workspace for entering statement lines and matching them to cashbook entries by account, date, direction and amount. No bank connectivity is enabled.
- Added inventory minimum/reorder level field and low-stock alerts.
- Added purchase order creation with supplier, item, quantity, unit cost and expected delivery date. Receiving a purchase order updates inventory and stock movement records transactionally; partial receipts are supported.
- Purchase order access follows the existing inventory permission group. No sample records are created.


## School operations additions (21 Dec 2026)
- Added a school asset register for furniture, IT, electrical, laboratory, sports, library, vehicles and fixtures. Records support asset tags, purchase cost/date, supplier, location, custodian, condition, warranty, maintenance due and lifecycle status. Use status changes (including Lost/Disposed) rather than deleting historical assets.
- Added a visitor register with entry/check-out details, host, purpose, visitor type and pass number.
- Added a complaints and grievances register with category, priority, assignment, due date, status, resolution and Director review notes.
- Added a staff task register for assignments, deadlines, priorities, progress and completion.
- These modules create no sample records. Access is Director-controlled through new Assets and School Operations permission groups; staff tasks use the existing Staff permission group.


## Dynamic configuration implementation update (23 December 2026)

- The Director-managed `classSettings` collection is now the runtime source for class and section choices in student attendance and promotion, generic ERP record-creation forms, academic work, timetable allocation, and the examination planner.
- Promotion sequencing now follows the active configured class order rather than a fixed Play House–Class 10 list.
- Class-specific section choices cascade from the selected class in attendance, academic work, timetable allocation, generic record forms, and examination planning.
- The ERP asset URL and service-worker cache version were updated so browsers can request the revised application files.
- This is a first implementation slice, not a claim that every ERP setting is already dynamic. Remaining hard-coded configuration and module-specific lists still require audit and conversion. No Firebase records, permissions, security rules, legacy data, or public school website content were changed by this update.
- Validation and live deployment must be confirmed from the latest GitHub Actions run before treating this slice as released.


## Full dynamic class and section registry expansion (23 December 2026)

- Extended the Director-managed class registry to admissions, office class allocation, sibling class/section fields, student records, fee configuration, homework, assignments, learning resources, substitute duties, inventory applicability, vendor purchase bills, transport fee payments, admission enquiries, reports, ID cards, student examinations, class-wise marks, report cards, examination schedules and examination duties.
- Class labels such as `5` and legacy `Class 5` now resolve to the same configured class for class-based academic workflows.
- Section selectors cascade from the selected class in student attendance, attendance reports, promotion, academic work, timetable allocation, student exam entry, class-wise exams, report cards, examination planning, examination duties, ID cards, and generic add/edit forms.
- Added a persistent class-registry initialization marker. If the Director deliberately deletes every unused class, the ERP will not silently recreate the default class list on the next visit. Existing class records are preserved when the marker is added.
- First-run fallback options remain available until the Director opens Class & Section Management and initializes the central registry. Once initialized, only active configured classes are offered for new records; inactive classes remain in historical records.
- Added regression checks for registry initialization, dynamic class/section coverage, cascading sections and legacy class-label normalization.
- JavaScript syntax, ERP engine tests and browser/security smoke checks passed in the latest validation run. Firestore/Storage emulator validation still needs a clean pass; the current run hit an existing Firestore rules expression-evaluation limit in attendance tests. GitHub Pages deployment must also complete against the final commit before this update is considered live.
- No Firebase records were migrated or deleted, no security rules or access permissions were changed, and no public school website content was modified.


## Dynamic ERP dropdown configuration (23 December 2026)

- Added a Director-managed **ERP Configuration** workspace for approved dropdown fields such as school calendar, school events, communication audience, staff tasks, compliance and timetable days. It is intentionally allowlisted: workflow-critical statuses, finance codes and attendance codes are not freely editable.
- Custom options are applied to new and edited generic ERP forms. Restoring built-in options does not alter existing saved records.
- Updated the parent/student academic-work view to load sections for the linked class, and normalized legacy class labels when editing examination plans and duties.
- Final ERP script and service-worker cache versions were refreshed after these changes.
- JavaScript syntax, ERP engine tests, browser smoke checks and Supabase gateway validation pass. Firestore/Storage emulator validation remains blocked by the existing rules expression-evaluation limit in staff-attendance tests; this change did not modify Firestore or Storage rules.
## Timetable planner — semi-automatic draft workflow (24 Dec 2026)

- Added an **Auto Generate & Approval** tab to the existing `/erp/` timetable planner.
- Draft generation uses active class/section settings, active subject targets, teacher-subject eligibility, configured teacher weekly maximums, existing timetable allocations, and free class/teacher periods.
- Existing timetable entries are treated as fixed during generation. The generator only proposes additional vacant periods.
- Generated periods are stored as a draft in the existing Timetable ERP configuration record; generation does not write to or delete active timetable rows.
- Only the Director can approve. Approval rechecks class and teacher slot conflicts, then appends the generated periods to `personSchedules`. Existing records are not deleted.
- The ERP script cache version was advanced to `20261224-timetableplanner2`.

Validation performed: JavaScript syntax parse after removing the 13 top-level ES module import declarations; source checks confirmed the new tab, draft action, approval action and draft persistence key are present. A live browser/Firestore dummy-data test has **not** been run in this change.

Remaining timetable work before calling this complete: combined-class/group scheduling, configurable consecutive-period and teacher unavailability constraints, smarter subject distribution/regeneration, substitution recommendations, and user-selected print filters. Activities such as yoga, dance, art or robotics are optional timetable choices; there are no mandatory activity periods or weekly activity caps.
