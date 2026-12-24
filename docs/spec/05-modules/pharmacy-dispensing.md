# Pharmacy dispensing

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/07-prescription-payment-and-pharmacy.md). All modules: [module table](README.md).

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

Made from the settings register on 23 December 2026 (16 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m13.counselling.blocksHandover` | Counselling must be done before the hand-over | Off | Yes |
| `m13.counselling.requiredFor` | Patients put on the Counselling page when stock is reserved | `["NEW_MEDICINE", "CONTROLLED"]` | Yes |
| `m13.dispensing.medicinesWaitForPayment` | Medicines wait for payment: an outpatient pays before the medicine is handed over | On | Yes |
| `m13.dispensing.notSuppliedReasons` | Reasons for not supplying a prescription | `["BOUGHT_OUTSIDE", "NO_MONEY", "PATIENT_REFUSED", "OUT_OF...` | Yes |
| `m13.dispensing.partialReasonRequired` | Giving less than ordered needs a reason | On | Yes |
| `m13.dispensing.partialReasons` | Reasons allowed for giving less than ordered | `["LOW_STOCK", "PATIENT_ASKED_PART", "DOCTOR_CHANGED", "AL...` | Yes |
| `m13.dispensing.quarantinePlaces` | Places that may receive expired or recalled stock | `[]` | Yes |
| `m13.dispensing.recipientNameRequired` | Name of the person who collects the medicine | `CONTROLLED` | Yes |
| `m13.dispensing.returnDefault` | A medicine brought back by a patient | `DESTROY` | Yes |
| `m13.dispensing.secondCheckScope` | Medicines that need a second person before release | `["CONTROLLED"]` | Yes |
| `m13.dispensing.substitutionSecondPerson` | A change of medicine needs a second person | `NOT_APPROVED_SUBSTITUTE` | Yes |
| `m13.dispensing.technicianMayDispense` | Pharmacy technicians may dispense ordinary medicines | On | Yes |
| `m13.facilityTimeZone` | Pharmacy time zone (from M02) | none (entered by the hospital) | Yes |
| `m13.governedConfig` | Controlled medicine rules, reasons and checks | none (entered by the hospital) | Yes |
| `m13.handover.witnessJobs` | Jobs that may witness a controlled medicine at the pharmacy | `["jobnurse", "jobtriagenurse", "jobtheatrenurse", "jobwar...` | No |
| `m13.queue.prescriptionGroupMinutes` | Minutes apart medicines of one patient may arrive and share a prescription number | `60` | Yes |

Partial-dispense defaults (2026-12-20): basis is the drawn pharmacy screen (5-pharmacy.html give-less reasons) and good dispensing practice that a short supply is explained and traceable. Changes are maker-checker governed configuration (one proposes, another approves, V562 widens the kind list). Until a version is approved the defaults apply, so behaviour is unchanged. Switching the reason off is the pharmacy administrator's audited decision; a reason that is given must still be in the list.

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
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

- Service: pharmacy-core. Contract: 5 files, 100 operations, 12 with a described answer.
- Acceptance: 0 of 50 items in `registers/acceptance/modules/pharmacy-dispensing.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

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
| Contracts (`contracts/openapi/`) | `medicuria-m13-pharmacy-admin-requests-v1.yaml`, `medicuria-m13-pharmacy-medicine-reference-v1.yaml`, `medicuria-m13-pharmacy-order-deliveries-v1.yaml`, `medicuria-m13-pharmacy-supplier-follow-up-v1.yaml`, `medicuria-m13-pharmacy-v1.json` |
| Screens | M13-S01, M13-S02, M13-S03, M13-S04, M13-S05, M13-S06, M13-S07 |
| Requirement IDs (`registers/acceptance/specifications/pharmacy-dispensing.json`) | M13-SPEC-LIFECYCLE, M13-UX-PERSONAS, M13-UX-WORKFLOW, M13-S01-FIELDS, M13-S01-ACTION, M13-S02-FIELDS, M13-S02-ACTION, M13-S03-FIELDS, M13-S03-ACTION, M13-S04-FIELDS, M13-S04-ACTION, M13-S05-FIELDS, M13-S05-ACTION, M13-S06-FIELDS, M13-S06-ACTION, M13-S07-FIELDS, M13-S07-ACTION, M13-FLOW-W05, M13-PRINT-P06, M13-SAFETY-H03, M13-UX01, M13-UX02, M13-UX03, M13-UX04, M13-UX05, M13-UX06, M13-UX07, M13-UX08, M13-UX09, M13-UX10, M13-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/pharmacy-dispensing.json`) | M13-LIFECYCLE, M13-GATE-FUNCTIONAL, M13-GATE-API, M13-GATE-DATABASE, M13-GATE-WEB, M13-GATE-NATIVE, M13-GATE-SECURITY, M13-GATE-RELIABILITY, M13-GATE-INTEGRATION, M13-GATE-REPORTS, M13-GATE-OPERATIONS, M13-GATE-CLINICAL |
