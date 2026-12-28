# Medication prescribing

**Stage: 3 Checked.** A doctor can choose a medicine, answer the safety checks, sign, print the prescription, and the pharmacy receives it without another step.  
**Next step to the following stage:** the hospital's medicines list and prescribing rules are in force, and a doctor of the hospital prescribes for an invented patient on the demo without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes.

It runs only when its Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)). All modules: [module table](README.md). Step by step: [workflow page](../../workflows/07-prescription-payment-and-pharmacy.md).

## What it is for

Lets the doctor prescribe, checks the order against allergies, interactions and dose rules, and sends it to the pharmacy queue.

## Who uses it

- Doctors, specialists and anaesthetists prescribe. Nurses, pharmacists and ward managers read.
- Jobs with its pages in their menu: Anaesthetist, Doctor, Nurse, Pharmacist, Specialist doctor, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor chooses the medicine, dose, route, times, length and **the quantity to give**, and signs. No other person authorises it by default.
- Allergy, interaction and dose checks run at the signature. When one asks for an answer, the page says "Not sent yet" or "Saved as a draft, not sent" and why. **A draft never reaches the pharmacy.**
- A signed prescription appears in the pharmacy queue by itself, normally within half a minute.
- A signed prescription without a quantity is not in the queue. The pharmacy sees it under "Quantity missing", and the doctor writes the quantity.
- If the pharmacy's service refuses a prescription, the prescriber gets a message.
- Payment does not hold back the prescription. It holds back the hand-over at the pharmacy.
- Doses fall at round times. If the first dose was missed, one new time can be set.
- A medicine can be prescribed again, changed, held or stopped. Stops reach the pharmacy and the ward.
- A second check of high-alert prescriptions is a setting (`workflowRules.medication.high_alert_second_check`, off).
- Printed here: prescription.

## Screens

Doctors usually prescribe from the consultation. The pages of the module:

| Screen | Address |
|---|---|
| Medication worklist | `/workforce/prescriptions/medication-worklist` |
| Medication reconciliation | `/workforce/prescriptions/medication-reconciliation` |
| Prescription editor | `/workforce/prescriptions/prescription-editor` |
| Medication safety review | `/workforce/prescriptions/medication-safety-review` |
| Medication order detail | `/workforce/prescriptions/medication-order-detail` |
| Medication hold and cancellation | `/workforce/prescriptions/medication-hold-and-cancellation` |
| Medication reassessment queue | `/workforce/prescriptions/medication-reassessment-queue` |

## Settings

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
| `workflowRules.medication.lists_second_person` | Another person approves the prescribing rules and the interaction list | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 2 files, 44 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (26, in the database of clinical-core, schema `public`): `medication_*`.
- Sends: `medication.order.changed`, `medication.release.stop_requested` to M13; `medication.question.asked`, `medication.order.allergy_stopped`, `medication.order.pharmacy_refused` to M37.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Prescriptions, changes and stops go to pharmacy (M13) and to the ward's dose list (M09).
- Uses allergies (M07) and the formulary and rules of clinical content (M30).

## Done when

- [ ] A doctor prescribes two medicines in one consultation and signs without help.
- [ ] Both stand in the pharmacy queue within a minute, with the patient's name and the right quantity.
- [ ] A medicine that matches a recorded allergy is not sent before the doctor writes a reason.
- [ ] The doctor stops a prescription, and the pharmacy sees "Stop requested" and cannot hand it over.
- [ ] The printed prescription shows the hospital, the patient, the medicine, the dose, the length and the prescriber.
- [ ] A receptionist who tries to prescribe is refused.
- [ ] The same work is done once in French.
- [ ] A doctor prescribes on a phone without a cut-off field.

## Not built or not proven

- A new hospital must load its medicines list and approve a rule package. Until then a prescription stays a draft and the page says so. Without an approved release time the pharmacy cannot release. The first-day clinical set-up page shows what is missing and who approves it.
- Without a hospital interaction list nothing is compared. The doctor ticks that they checked the interactions themselves.
- The clinical rules have no clinical approval from this project. The hospital approves its own.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M08 |
| File stem | medication-prescribing |
| Issue #71 gate | `MEDICURIA_M08_ENABLED` and `MEDICURIA_M08_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m08-medication-v1.json`, `medicuria-m08-pharmacy-prescription-v1.yaml` |
