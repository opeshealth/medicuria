# Medication administration

**Stage: 3 Checked.** A nurse can open the doses due, check patient and medicine by hand, and record each dose as given, omitted, refused or held.  
**Next step to the following stage:** the hospital's rules for giving medicines are in force, and a ward nurse does one round for an invented patient on the demo without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

It runs only when its Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)). All modules: [module table](README.md). Step by step: [workflow page](../../workflows/09-inpatient-stay.md).

## What it is for

Shows the doses due on the ward, checks patient and medicine at the bedside, and records given, omitted, refused or held doses once each.

## Who uses it

- Nurses give and record. Ward managers follow late doses. Doctors and pharmacists read.
- Jobs with its pages in their menu: Doctor, Nurse, Pharmacist, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The nurse opens the list of doses due, checks the patient and the medicine, and records the result.
- Given, omitted, refused and held are different results. All but "given" ask for a reason.
- A late dose can still be recorded, with its reason. A dose has one result, even after a lost reply.
- A controlled medicine always needs a witness. This is not a setting.
- Without a scanner the nurse checks by hand; a second person confirms such a dose (`workflowRules.medication.manual_dose_second_person`, on).
- A correction is added to the record. The first entry stays.
- An entry taken back ("recorded in error") is never shown or counted as given. The dose does not come back on the round: the nurse reads that the doctor must enter a new time when the patient still needs it.
- Printed here: medication administration record.

## Screens

| Screen | Address |
|---|---|
| Medication administration record | `/workforce/medication-administration/medication-administration-record` |
| Bedside dose verification | `/workforce/medication-administration/bedside-dose-verification` |
| Administration recording | `/workforce/medication-administration/administration-recording` |
| Omitted, refused or held dose | `/workforce/medication-administration/omitted-refused-or-held-dose` |
| Administration correction | `/workforce/medication-administration/administration-correction` |

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m09.administration.sites` | Sites offered when giving a medicine | `["EXISTING_DRIP_LINE", "LEFT_ARM", "RIGHT_ARM", "ABDOMEN"...` | on a page |
| `m09.administrationPolicy` | Dose administration policy | none (the hospital enters it) | on a page |
| `m09.scanMaxAgeSeconds` | Maximum age of a bedside scan, in seconds | empty: the value given at installation counts | on a page |
| `m09.witness.bedsidePin` | Witness may confirm at the bedside with staff ID and PIN | on | on a page |
| `workflowRules.medication.manual_dose_second_person` | A second person confirms a dose given without scanning | on | on a page |
| `m09.check.ownScanReasons` | The hospital's own reasons why the scanner was not used | none | on a page |
| `workflowRules.medication.dose_batch_and_expiry` | The nurse writes the batch number and expiry of every dose | on | on a page |
| `medication.witness_list` | Medicines that always need a witness, besides the controlled ones | none | on a page |
| `workflowRules.medication.policy_second_person` | Another person approves the rules for giving medicines | on | on a page |
| `workflowRules.medication.correction_second_person` | Another person countersigns a corrected dose | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 1 file, 21 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (7, in the database of clinical-core, schema `public`): `medication_dose_*`, `medication_admin_policy`.
- Sends: `MedicationDoseNotAdministered`, told to the doctor through M10's relay.
- Receives: patient and device match asked from M36.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Doses come from prescribing (M08). The medicines of an admitted patient come from the stock of the department (stores, M22: Department stock) while the hospital rule `workflowRules.medication.ward_orders_from_department_stock` is on, which is the default; with the rule off, and for an order written before 28 December 2026, they come from pharmacy (M13).
- The encounter and bed come from M04; allergies from M07.

## Done when

- [ ] A medicine the doctor signs for a patient in a bed appears in the nurse's list at the right round times.
- [ ] A nurse gives a dose with the hand check and the second person, and it shows as given with name and time.
- [ ] A refused dose is recorded with its reason, and the doctor is told.
- [ ] A controlled medicine cannot be recorded as given without a witness.
- [ ] A dose the doctor stopped can no longer be given.
- [ ] The printed record agrees with the screen.
- [ ] A cashier who tries to record a dose is refused.
- [ ] A nurse does a round in French, on a phone or tablet at the bedside.

## Not built or not proven

- 28 December 2026, written and not yet checked on the demo: a dose of an order supplied from department stock no longer says "Awaiting pharmacy" on the round (`pharmacyState` DEPARTMENT_STOCK).
- 28 December 2026, written and not yet checked on the demo: a dose recorded as given lowers the stock of the department by itself. The event `MedicationAdministered` now also carries the medicine (formulary entry and name), the dose and its unit, the encounter, the ward of the patient's bed, the hospital number of the patient, the nurse and who supplies the order (`supplySource`); `MedicationAdministrationCorrected` carries the supplier and the corrected dose. `DoseStockRelay` sends the doses of orders supplied from department stock to the stores (operations M22, `POST .../department-stock/doses`, right `m22:dose_use`), with the event id as the key, so a dose is counted once; a medicine the family brought takes nothing. An outage of the stores keeps the event waiting. See stores for the rules of the stock book.
- Not proven: the relay against a running stores service, and the events written before this change (they carry no supplier, so the relay marks them done without a call).
- A new hospital must approve its rules for giving medicines (how early, how late, which privilege). Until then every dose is refused.
- Bedside scanning with real scanners is not proven.
- Automatic tests use invented data; they are not hospital approval.
- 28 December 2026, written and not yet checked on the demo: the orders worklist says `stayEnded` and the nurse's Doctor's orders leaves out the orders of a visit that is over.

## For developers

| Item | Values |
|---|---|
| Module ID | M09 |
| File stem | medication-administration |
| Issue #71 gate | `MEDICURIA_M09_ENABLED` and `MEDICURIA_M09_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m09-medication-administration-v1.json` |
