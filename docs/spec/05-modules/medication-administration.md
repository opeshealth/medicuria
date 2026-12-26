# Medication administration

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/09-inpatient-stay.md). All modules: [module table](README.md).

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
- Printed here: medication administration export.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Medication administration record | `/workforce/medication-administration/medication-administration-record` | Due doses, actual times, status text, route, late and held markers | Open due dose |
| Bedside dose verification | `/workforce/medication-administration/bedside-dose-verification` | Patient identifiers, dose ID, medication, barcode result, route, current order and safety status | Confirm required checks |
| Administration recording | `/workforce/medication-administration/administration-recording` | Actual dose and unit, route, administration time, site, actor, witness when required | Record administration |
| Omitted refused or held dose | `/workforce/medication-administration/omitted-refused-or-held-dose` | Dose ID, outcome category, reason, clinical escalation and review time | Record non-administration |
| Administration correction | `/workforce/medication-administration/administration-correction` | Original record, proposed correction, reason, witness and audit history | Submit linked correction |

## Settings

5 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m09.administration.sites` | Sites offered when giving a medicine | `["EXISTING_DRIP_LINE", "LEFT_ARM", "RIGHT_ARM", "ABDOMEN"...` | on a page |
| `m09.administrationPolicy` | Dose administration policy | none (the hospital enters it) | on a page |
| `m09.scanMaxAgeSeconds` | Maximum age of a bedside scan, in seconds | none (the hospital enters it) | on a page |
| `m09.witness.bedsidePin` | Witness may confirm at the bedside with staff ID and PIN | on | on a page |
| `workflowRules.medication.manual_dose_second_person` | A second person confirms a dose given without scanning | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 1 file, 21 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (7, in the database of clinical-core, schema `public`): `medication_dose_*`, `medication_admin_policy`.
- Sends: `MedicationDoseNotAdministered`, told to the doctor through M10's relay.
- Receives: patient and device match asked from M36.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Doses come from prescribing (M08). Medicines come from pharmacy (M13).
- The encounter and bed come from M04; allergies from M07.

## Not built or not proven

- A new hospital must approve its rules for giving medicines (how early, how late, which privilege). Until then every dose is refused.
- `m09.scanMaxAgeSeconds` has no starting value.
- Bedside scanning with real scanners is not proven.
- None of the 44 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M09 |
| File stem | medication-administration |
| Issue #71 gate | `MEDICURIA_M09_ENABLED` and `MEDICURIA_M09_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m09-medication-administration-v1.json` |
| Screens | M09-S01, M09-S02, M09-S03, M09-S04, M09-S05 |
| Requirement IDs (`registers/acceptance/specifications/medication-administration.json`) | M09-SPEC-LIFECYCLE, M09-UX-PERSONAS, M09-UX-WORKFLOW, M09-S01-FIELDS, M09-S01-ACTION, M09-S02-FIELDS, M09-S02-ACTION, M09-S03-FIELDS, M09-S03-ACTION, M09-S04-FIELDS, M09-S04-ACTION, M09-S05-FIELDS, M09-S05-ACTION, M09-FLOW-W05, M09-PRINT-P07, M09-SAFETY-H03, M09-UX01, M09-UX02, M09-UX03, M09-UX04, M09-UX05, M09-UX06, M09-UX07, M09-UX08, M09-UX09, M09-UX10, M09-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P07, PLATFORM-H03 |
| Other acceptance items (`registers/acceptance/modules/medication-administration.json`) | M09-LIFECYCLE, M09-GATE-FUNCTIONAL, M09-GATE-API, M09-GATE-DATABASE, M09-GATE-WEB, M09-GATE-NATIVE, M09-GATE-SECURITY, M09-GATE-RELIABILITY, M09-GATE-INTEGRATION, M09-GATE-REPORTS, M09-GATE-OPERATIONS, M09-GATE-CLINICAL |
