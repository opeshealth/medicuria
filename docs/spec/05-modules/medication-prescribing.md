# Medication prescribing

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/07-prescription-payment-and-pharmacy.md). All modules: [module table](README.md).

## What it is for

Lets the doctor prescribe, checks the order against allergies, interactions and dose rules, and sends it straight to the pharmacy queue.

## Who uses it

- Doctors, specialists and anaesthetists prescribe. Nurses, pharmacists and ward managers read.
- Jobs with its pages in their menu: Anaesthetist, Doctor, Nurse, Pharmacist, Specialist doctor, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor chooses the medicine, dose, route, times and length, and signs. The pharmacy sees it at once. No other person authorises it by default.
- Allergy, interaction and dose checks run before signing. A match asks for a written reason.
- Doses fall at round times. If the first dose was missed, one new time can be set.
- A medicine can be prescribed again, changed, held or stopped. Stops reach the pharmacy and the ward.
- A second check of high-alert prescriptions is a setting (`workflowRules.medication.high_alert_second_check`, off).
- Printed here: prescription.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Medication worklist | `/workforce/prescriptions/medication-worklist` | Active orders, review-required flags, status, prescriber and fulfilment | Open medication order |
| Medication reconciliation | `/workforce/prescriptions/medication-reconciliation` | Reported, prescribed and external medications, source, last dose, discrepancies | Confirm reconciliation |
| Prescription editor | `/workforce/prescriptions/prescription-editor` | Drug and formulation, dose and unit, route, frequency, duration, indication, weight when required | Request safety assessment |
| Medication safety review | `/workforce/prescriptions/medication-safety-review` | Input freshness, allergy and interaction findings, missing facts, rule version, approved override fields | Authorize reviewed order |
| Medication order detail | `/workforce/prescriptions/medication-order-detail` | Signed prescription, safety revision, fulfilment, administrations, changes | Request order change |
| Medication hold and cancellation | `/workforce/prescriptions/medication-hold-and-cancellation` | Reason, effective time, pending dispensing, already released doses | Submit hold or cancellation |
| Medication reassessment queue | `/workforce/prescriptions/medication-reassessment-queue` | Changed inputs, affected active orders, priority and responsible prescriber | Reassess affected order |

## Settings

12 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m08.ruleAndReleasePolicy` | Prescribing rule package and release policy | none (the hospital enters it) | on a page |
| `medication.review_after_hours` | Hours after which an authorised medicine order is due for review | `72` | on a page |
| `medication.roundTimes.bedtime` | Medication round times: at bedtime | `22:00` | on a page |
| `medication.roundTimes.daysAhead` | Days of doses made at once when an order has no end | `14` | on a page |
| `medication.roundTimes.fourTimesDaily` | Medication round times: four times a day | `00:00,06:00,12:00,18:00` | on a page |
| `medication.roundTimes.onceDaily` | Medication round times: once a day | `08:00` | on a page |
| `medication.roundTimes.threeTimesDaily` | Medication round times: three times a day | `06:00,14:00,22:00` | on a page |
| `medication.roundTimes.twiceDaily` | Medication round times: twice a day | `08:00,20:00` | on a page |
| `workflowRules.medication.high_alert_second_check` | Another person must check a high-alert prescription before it is signed | off | on a page |
| `workflowRules.medication.reconciliation_second_person` | Another person must confirm a medicines reconciliation | off | on a page |
| `workflowRules.prescription.allergies_read_before_signing` | The prescriber confirms having read the allergies before signing a prescription | on | on a page |
| `workflowRules.prescription.unknown_inputs_doctor_may_proceed` | The prescriber may go on when safety information cannot be known | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 2 files, 40 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (26, in the database of clinical-core, schema `public`): `medication_*`.
- Sends: `medication.order.changed`, `medication.release.stop_requested` to M13; `medication.question.asked`, `medication.order.allergy_stopped`, `medication.order.pharmacy_refused` to M37.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Prescriptions, changes and stops go to pharmacy (M13) and to the ward's dose list (M09).
- Uses allergies (M07) and the formulary and rules of clinical content (M30).
- Leads this path across modules: medication.

## Not built or not proven

- A new hospital must load its formulary and approve a rule package and a release time. Until then prescribing is refused. The first-day clinical set-up page shows what is missing and who approves it.
- The clinical rules have no clinical approval from this project. The hospital approves its own.
- None of the 51 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
