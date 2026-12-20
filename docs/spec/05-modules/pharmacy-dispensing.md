# Pharmacy dispensing

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Shows prescriptions in the pharmacy queue, reserves stock, dispenses and hands over, and keeps batch and expiry traceable.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Pharmacist, Pharmacy technician.
- Users named in the source architecture: Pharmacist; pharmacy stock officer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Dispensing queue | `/workforce/pharmacy/dispensing-queue` | Patient, authorized prescription, priority, reservation and release status | Open dispensing workbench |
| Dispensing workbench | `/workforce/pharmacy/dispensing-workbench` | Order, quantity, batch, expiry, substitution approval, preparation checks | Reserve selected stock |
| Clinical release review | `/workforce/pharmacy/clinical-release-review` | Dispense ID, order version, safety review, ticket expiry and current decision | Consume release authorization |
| Dispensing handover | `/workforce/pharmacy/dispensing-handover` | Durable authorization, patient or recipient check, quantity and instructions | Confirm physical handover |
| Dispensing exceptions | `/workforce/pharmacy/dispensing-exceptions` | Unknown response, consumed ticket, actual handover evidence, stock discrepancy | Submit reconciled outcome |
| Medication stock and expiry | `/workforce/pharmacy/medication-stock-and-expiry` | Product, batch, location, available and reserved quantity, expiry | Open batch record |
| Medication receipt return and adjustment | `/workforce/pharmacy/medication-receipt-return-and-adjustment` | Movement type, batch, quantity, source, reason and approval | Submit stock movement |

## Main workflows

- Life cycle: reserve → authorize release → prepare → hand over → reconcile; batch/expiry and quantity traceable.
- Reserve stock, request clinical release, prepare, consume valid ticket then hand over; unknown consume response blocks repeat and enters reconciliation.
- A lost reply when releasing a dispense never leads to a repeat dispense; the case goes to reconciliation.
- Hospital drug and stock lists are never deleted by an agent; removal is a status change by an administrator.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m13.governedConfig` | Controlled medicine rules, reasons and checks | none (entered at installation) |
| `m13.facilityTimeZone` | Pharmacy time zone (from Appointments and scheduling) | none (entered at installation) |
| `m13.dispensing.partialReasonRequired` | Giving less than ordered needs a reason (governed config kind `DISPENSING`, key `PARTIAL_REASON_REQUIRED`, body `{"required":true\|false}`) | On |
| `m13.dispensing.partialReasons` | Reasons allowed for giving less (kind `DISPENSING`, key `PARTIAL_REASONS`, body `{"codes":[...]}`) | `LOW_STOCK`, `PATIENT_ASKED_PART`, `DOCTOR_CHANGED`, `ALLERGY_DOCTOR_ASKED` |

Partial-dispense defaults (2026-12-20): basis is the drawn pharmacy screen (5-pharmacy.html give-less reasons) and good dispensing practice that a short supply is explained and traceable. Changes are maker-checker governed configuration (one proposes, another approves, V562 widens the kind list). Until a version is approved the defaults apply, so behaviour is unchanged. Switching the reason off is the pharmacy administrator's audited decision; a reason that is given must still be in the list.

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| Dispensed stock reconciled by someone other than the person who handed over | `workflowRules.pharmacy.reconcile_second_person` | Off | hardcoded | Shortest real path. |
| A generic substitution approved by a second person | `workflowRules.pharmacy.substitution_second_approval` | Off | hardcoded | Pharmacist substitutes generically (Cameroon practice); audited. |
| A dispensing exception resolved by a second person | `workflowRules.pharmacy.exception_second_person` | Off | hardcoded | Shortest real path. |
| Quarantined stock released by a second person | `workflowRules.pharmacy.quarantine_release_second_person` | On | hardcoded | Good distribution practice for recalled or suspect stock. |
| Every stock movement needs a request approved by a second person | `workflowRules.pharmacy.stock_movement_second_approval` | Off | hardcoded | Shortest real path. |
| Handover witness per product | `pharmacy governed config witnessRequired` | Per product; always on for products marked controlled | already a setting | Already a governed setting. Controlled-drug witness is fixed. |

Refuses until configured (installation must supply a value):

- No product control rule, preparation checks or recipient checks: dispensing refused. The installation supplies: non-clinical default per product (not controlled, no witness, limit = ordered quantity); controlled list chosen by the pharmacist.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Duplicate dose/dispense/payment.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. pharmacy-core (about 3,000 lines), 8 migrations, contract.
- Acceptance: 0 of 50 items in `registers/acceptance/modules/pharmacy-dispensing.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- Release authority needs an issuer token exchange (synthetic in the demo).
- Every product needs a control rule before it can be dispensed (fail-closed).
- Needs real formulary and stock codes (Issue #71 input).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M13 |
| File stem | pharmacy-dispensing |
| Issue #71 gate | `MEDICURIA_M13_ENABLED` and `MEDICURIA_M13_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m13-pharmacy-v1.json |
| Screens | M13-S01, M13-S02, M13-S03, M13-S04, M13-S05, M13-S06, M13-S07 |
| Requirement IDs (`registers/acceptance/specifications/pharmacy-dispensing.json`) | M13-SPEC-LIFECYCLE, M13-UX-PERSONAS, M13-UX-WORKFLOW, M13-S01-FIELDS, M13-S01-ACTION, M13-S02-FIELDS, M13-S02-ACTION, M13-S03-FIELDS, M13-S03-ACTION, M13-S04-FIELDS, M13-S04-ACTION, M13-S05-FIELDS, M13-S05-ACTION, M13-S06-FIELDS, M13-S06-ACTION, M13-S07-FIELDS, M13-S07-ACTION, M13-FLOW-W05, M13-PRINT-P06, M13-SAFETY-H03, M13-UX01, M13-UX02, M13-UX03, M13-UX04, M13-UX05, M13-UX06, M13-UX07, M13-UX08, M13-UX09, M13-UX10, M13-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/pharmacy-dispensing.json`) | M13-LIFECYCLE, M13-GATE-FUNCTIONAL, M13-GATE-API, M13-GATE-DATABASE, M13-GATE-WEB, M13-GATE-NATIVE, M13-GATE-SECURITY, M13-GATE-RELIABILITY, M13-GATE-INTEGRATION, M13-GATE-REPORTS, M13-GATE-OPERATIONS, M13-GATE-CLINICAL |
