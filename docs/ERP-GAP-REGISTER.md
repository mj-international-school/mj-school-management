# M.J. International School ERP — Verified Gap Register

**Assessment baseline:** branch `fresh-app-rebuild`, application `/erp/`  
**Baseline commit reviewed:** `c7970c9e890830bd341e5c3f39a30200901f8ea4`  
**Scope:** source and automated-workflow review only. No application code, live records, Firebase configuration, or public school website changes were made during this assessment.

## Operating decision

Retain the existing ERP. Improve verified gaps incrementally; do not rebuild, replace working modules, migrate legacy data, or move development to `/fresh-app/`. Keep the existing `schoolDataFresh2027` data namespace and free-tier services. Any paid service or public-school-website change requires separate explicit approval.

## Verified gaps and priorities

| Priority | Area | Verified current state / evidence | Required improvement | Acceptance evidence |
|---|---|---|---|---|
| P0 — Security review | Director identity / Firestore rules | `firestore.rules` grants Director status to a hard-coded Firebase UID as well as active Director profiles. This is a legacy bootstrap exception and needs an explicit security review. | Verify the UID is the intended Director account, document the bootstrap purpose, and assess a safe migration path before changing it. Do not remove the exception until replacement access is proven. | Emulator tests cover valid Director, inactive Director, non-Director, and bootstrap-account cases; no lockout; rules deployment succeeds. |
| P0 — Reliability | Audit trail | `erp/app.js` routes CRUD writes through audit helpers, but `writeAuditLog()` catches audit-write errors and only logs a warning. Business writes can therefore succeed without a durable audit event. | Design a reliable audit-write strategy, including failure handling and batch/transaction behavior. Avoid claiming atomicity where Firestore cannot provide it. | Tests prove failed audit writes are visible and handled; critical changes cannot silently pass without the required audit outcome; no duplicate or misleading audit events. |
| P1 — Data architecture | School isolation / tenancy | Current ERP uses the fixed `schoolDataFresh2027` namespace. The reviewed rules do not enforce a per-record `schoolId` boundary. This is a single-school deployment, not a multi-tenant SaaS boundary. | Keep current single-school model. If multi-school use is ever required, design and test tenant isolation as a separate approved architecture project. | Explicit documented single-school scope; if expanded later, cross-school read/write denial tests. |
| P1 — Parent experience | Parent portal | Parent portal currently displays linked-child attendance, fee ledger, payments/receipts, published results and homework. Transport status and parent-teacher messaging are not present in the inspected parent portal. | Add only after confirming the required data model and Director-controlled permissions; start with parent notices and transport status if supported by reliable records. | Parent account sees only linked children; published/authorized data only; permission and Firestore rules tests pass. |
| P1 — Communication | WhatsApp / SMS | Communication and reports prepare device handoff links for manual review and sending. No automated delivery provider is enabled. | Keep manual handoff as the free default. Consider provider integration only after cost, consent, template, delivery-status and approval requirements are defined and explicitly approved. | Manual links remain functional; any future provider is opt-in, tested, and has documented cost/consent controls. |
| P1 — Payments | Online fee payment | The reviewed ERP source contains fee billing and receipt workflows, but no payment-gateway webhook integration was identified. | Do not add a paid gateway without approval. If requested, design reconciliation, idempotent callbacks, refunds and receipt issuance first. | Verified sandbox payment lifecycle and duplicate-callback tests before production activation. |
| P2 — Attendance imports | CSV / bulk attendance import | CSV export is present in reports; no attendance CSV import was identified in the inspected ERP source. | Add only if school operations require it, with preview, validation, duplicate detection and rollback-safe commit. | Invalid rows rejected with reasons; valid rows previewed; no duplicate attendance; audit events recorded. |
| P2 — Integrations | Biometric attendance | No biometric integration was identified in the reviewed source. | Treat as optional future integration; first define supported device/protocol and data protection requirements. | Device-specific test plan, duplicate handling, offline behavior and Director-controlled reconciliation. |
| P2 — Transport | Live GPS tracking | Transport administration exists, but the UI states GPS tracking is a future optional integration and no live tracking or paid GPS service is enabled. | Keep disabled unless explicitly approved with a provider, budget and privacy safeguards. | No location collection while disabled; any future integration has access controls and consent/retention policy. |
| P2 — Architecture | Dedicated API/service layer | The inspected ERP browser app calls Firebase services directly; a separate application API layer was not established in the reviewed source. | Do not introduce a backend rewrite by default. Reassess only for a concrete need such as trusted server-side integrations or privileged workflows. | Threat model, service boundaries, secrets handling and regression tests before adoption. |

## Existing capabilities to preserve

- Staff ID/password and student admission-number/password sign-in; Director email sign-in.
- Director-controlled role and per-user permission overrides with default-deny behavior.
- Separate student and staff attendance workflows, including proxy request evidence and Director approval.
- Fee configuration, billing, recurring charges, back dues, student ledger, receipts and financial reports.
- HR, payroll, leave, timetable, academics, inventory, documents, backup and parent portal foundations.
- Existing Firestore and Supabase integration and the free-tier operating constraint.

## Execution sequence

1. **Security review first:** inspect and test the Director bootstrap UID and relevant Firestore rule boundaries. Do not change identity rules until lockout-safe tests exist.
2. **Audit reliability second:** map every write path, batch and transaction; then implement and test a non-silent audit failure policy.
3. **Parent portal and communication next:** confirm data fields and permission model before extending screens.
4. **Optional integrations last:** payment gateway, biometric attendance and GPS remain off pending explicit approval and cost/privacy review.

## Verification boundary

The reviewed commit's four push-triggered workflow runs completed successfully: Firestore/Storage security tests, school app security-rule validation, GitHub Pages deployment, and Supabase storage gateway validation. The deployment workflow checks JavaScript syntax, engine/pilot/smoke tests, emulator security tests, and live ERP entry-point/assets reachability.

These results establish automated pipeline success, not a manual end-to-end test of every screen with real Director, staff, student and parent accounts. No such account-level test is claimed here.
