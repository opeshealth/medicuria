# Medication prescribing

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/07-prescription-payment-and-pharmacy.md). All modules: [module table](README.md).

## Purpose

Lets the doctor prescribe, checks the order against allergies, interactions and dose rules, and sends it straight to the pharmacy queue.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Pharmacist.
- The department-head tick adds this module's approval powers for: Doctor, Pharmacist.
- Users named in the source architecture: Prescriber; authorized medication reviewer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Medication worklist | `/workforce/prescriptions/medication-worklist` | Active orders, review-required flags, status, prescriber and fulfilment | Open medication order |
| Medication reconciliation | `/workforce/prescriptions/medication-reconciliation` | Reported, prescribed and external medications, source, last dose, discrepancies | Confirm reconciliation |
| Prescription editor | `/workforce/prescriptions/prescription-editor` | Drug and formulation, dose and unit, route, frequency, duration, indication, weight when required | Request safety assessment |
| Medication safety review | `/workforce/prescriptions/medication-safety-review` | Input freshness, allergy and interaction findings, missing facts, rule version, approved override fields | Authorize reviewed order |
| Medication order detail | `/workforce/prescriptions/medication-order-detail` | Signed prescription, safety revision, fulfilment, administrations, changes | Request order change |
| Medication hold and cancellation | `/workforce/prescriptions/medication-hold-and-cancellation` | Reason, effective time, pending dispensing, already released doses | Submit hold or cancellation |
| Medication reassessment queue | `/workforce/prescriptions/medication-reassessment-queue` | Changed inputs, affected active orders, priority and responsible prescriber | Reassess affected order |

## Main workflows

- Life cycle: draft → authorized → held/completed/discontinued; cancellation separate from fulfilment.
- Reconcile history, draft order, evaluate current safety inputs, review and authorize; hold/cancel and reassessment are explicit branches.
- Shortest real path (owner, 10 December): the doctor prescribes and the pharmacy sees it. No separate authorising person by default.
- Allergy, interaction and dose checks stay on. An override needs a reason.
- High-alert medicines keep an independent check by default; the owner is told before it is switched off.
- Cross-module journey led from here: Medication.
- Printed output owned here: prescription.

## Settings

Made from the settings register on 23 December 2026 (12 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m08.ruleAndReleasePolicy` | Prescribing rule package and release policy | none (entered by the hospital) | Yes |
| `medication.review_after_hours` | Hours after which an authorised medicine order is due for review | `72` | Yes |
| `medication.roundTimes.bedtime` | Medication round times: at bedtime | `22:00` | Yes |
| `medication.roundTimes.daysAhead` | Days of doses made at once when an order has no end | `14` | Yes |
| `medication.roundTimes.fourTimesDaily` | Medication round times: four times a day | `00:00,06:00,12:00,18:00` | Yes |
| `medication.roundTimes.onceDaily` | Medication round times: once a day | `08:00` | Yes |
| `medication.roundTimes.threeTimesDaily` | Medication round times: three times a day | `06:00,14:00,22:00` | Yes |
| `medication.roundTimes.twiceDaily` | Medication round times: twice a day | `08:00,20:00` | Yes |
| `workflowRules.medication.high_alert_second_check` | Another person must check a high-alert prescription before it is signed | Off | Yes |
| `workflowRules.medication.reconciliation_second_person` | Another person must confirm a medicines reconciliation | Off | Yes |
| `workflowRules.prescription.allergies_read_before_signing` | The prescriber confirms having read the allergies before signing a prescription | On | Yes |
| `workflowRules.prescription.unknown_inputs_doctor_may_proceed` | The prescriber may go on when safety information cannot be known | On | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| High-alert medicine order needs an independent check by a third person | `workflowRules.medication.high_alert_independent_check` | On | hardcoded | ISMP recommendation. Protects patients: tell the owner before switching off. |
| Medication reconciliation decided by someone other than the preparer | `workflowRules.medication.reconciliation_second_person` | Off | hardcoded | Single-clinician reconciliation is the norm. |

Refuses until configured (installation must supply a value):

- No prescribing rule package or evaluator: prescribing refused; formulary entry not active. The installation supplies: clinical: national formulary loaded through clinical content; rule package approved by the clinical content owner.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Stale allergy/order.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 2 files, 39 operations, 39 with a described answer.
- Acceptance: 0 of 51 items in `registers/acceptance/modules/medication-prescribing.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- No recorded end-to-end proof that a prescription reaches the pharmacy queue.
- Needs real formulary and interaction content through Terminology and clinical content (Issue #71 input).
- Prescribing is refused until a rule package is active.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M08 |
| File stem | medication-prescribing |
| Issue #71 gate | `MEDICURIA_M08_ENABLED` and `MEDICURIA_M08_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m08-medication-v1.json`, `medicuria-m08-pharmacy-prescription-v1.yaml` |
| Screens | M08-S01, M08-S02, M08-S03, M08-S04, M08-S05, M08-S06, M08-S07 |
| Requirement IDs (`registers/acceptance/specifications/medication-prescribing.json`) | M08-SPEC-LIFECYCLE, M08-UX-PERSONAS, M08-UX-WORKFLOW, M08-S01-FIELDS, M08-S01-ACTION, M08-S02-FIELDS, M08-S02-ACTION, M08-S03-FIELDS, M08-S03-ACTION, M08-S04-FIELDS, M08-S04-ACTION, M08-S05-FIELDS, M08-S05-ACTION, M08-S06-FIELDS, M08-S06-ACTION, M08-S07-FIELDS, M08-S07-ACTION, M08-FLOW-W05, M08-PRINT-P06, M08-SAFETY-H02, M08-UX01, M08-UX02, M08-UX03, M08-UX04, M08-UX05, M08-UX06, M08-UX07, M08-UX08, M08-UX09, M08-UX10, M08-ARCH-001, M08-ARCH-002 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T01, PLATFORM-W05, PLATFORM-P06 |
| Other acceptance items (`registers/acceptance/modules/medication-prescribing.json`) | M08-LIFECYCLE, M08-GATE-FUNCTIONAL, M08-GATE-API, M08-GATE-DATABASE, M08-GATE-WEB, M08-GATE-NATIVE, M08-GATE-SECURITY, M08-GATE-RELIABILITY, M08-GATE-INTEGRATION, M08-GATE-REPORTS, M08-GATE-OPERATIONS, M08-GATE-CLINICAL |
