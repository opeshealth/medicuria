# Blood bank

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/12-blood-bank.md). All modules: [module table](README.md).

## What it is for

Registers and screens blood units, keeps inventory, crossmatches, issues units and records bedside checks, transfusion and reactions.

## Who uses it

- Blood bank scientists. Doctors ask for blood. Nurses and ward managers receive and give it.
- Jobs with its pages in their menu: Blood bank scientist, Doctor, Nurse, Ward manager.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A donor is registered and a unit collected or received. It is screened before it can be used.
- The doctor asks for blood. The scientist crossmatches, reserves and issues.
- Blood leaves the bank once the patient has paid (`transfusions_wait_for_payment`, on). Admitted and emergency patients never wait. Reserved units that are not paid are shown.
- In an emergency blood can be released before the full tests. It is reviewed afterwards.
- The second check in the blood bank may be done by a qualified colleague; with `blood_second_check_by_colleague` at 0, only by the head.
- Two checks at the bedside come before the transfusion. A reaction stops it and is reported.
- Printed here: transfusion record.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Blood unit inventory | `/workforce/blood-bank/blood-unit-inventory` | Unit identifier, product, group, status, expiry and storage | Open blood unit |
| Blood unit intake and screening | `/workforce/blood-bank/blood-unit-intake-and-screening` | Origin, collection, component, screening results, quarantine and reviewer | Submit screening review |
| Compatibility and reservation | `/workforce/blood-bank/compatibility-and-reservation` | Patient, request, samples, compatibility results, selected unit and expiry | Reserve compatible unit |
| Blood unit issue and return | `/workforce/blood-bank/blood-unit-issue-and-return` | Unit, patient, issue time, custody, transport and return condition | Record unit movement |
| Bedside transfusion verification | `/workforce/blood-bank/bedside-transfusion-verification` | Patient identifiers, unit ID, product, prescription, compatibility and witness | Confirm transfusion checks |
| Transfusion monitoring and reaction | `/workforce/blood-bank/transfusion-monitoring-and-reaction` | Start and finish, observations, volume, suspected reaction and escalation | Record transfusion outcome |

Other pages in the menus: Donors and collection, Blood requests, Transfusion reactions, Discard register, Reports.

## Settings

17 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `blood_expiry_warning_days` | Days before expiry a unit is flagged | `7` | on a page |
| `blood_lab_one_person_allowed` | One person may record and validate a blood group or a cross-match (1 = yes, 0 = no) | `0` | on a page |
| `blood_request_consent_required` | Recorded transfusion consent is required before blood is requested (1 = yes, 0 = no) | `0` | on a page |
| `blood_reservation_hold_hours` | Hours a crossmatched reservation is kept | `24` | on a page |
| `blood_screening_tests_required` | Screening tests every unit needs before release | `["HIV", "HBSAG", "HCV", "SYPHILIS"]` | on a page |
| `blood_second_check_by_colleague` | A second qualified person of the blood bank may do the second check (1 = yes, 0 = no: the head only) | `1` | on a page |
| `blood_shelf_life_days_plasma` | Shelf life of frozen plasma, in days from collection | `365` | on a page |
| `blood_shelf_life_days_platelets` | Shelf life of platelets, in days from collection | `5` | on a page |
| `blood_shelf_life_days_red_cells` | Shelf life of red cells, in days from collection | `42` | on a page |
| `blood_shelf_life_days_whole_blood` | Shelf life of whole blood, in days from collection | `35` | on a page |
| `donor_max_age_years` | Oldest age at which a blood donor may give | `65` | on a page |
| `donor_min_age_years` | Youngest age at which a blood donor may give | `18` | on a page |
| `donor_min_haemoglobin_female_g_l` | Lowest haemoglobin (g/L) for a female donor | `120` | on a page |
| `donor_min_haemoglobin_male_g_l` | Lowest haemoglobin (g/L) for a male donor | `130` | on a page |
| `m15.compat` | Blood compatibility policy | none (the hospital enters it) | on a page |
| `m15.screening` | Blood screening policy | none (the hospital enters it) | on a page |
| `m15.storage` | Approved blood storage locations | none (the hospital enters it) | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 3 files, 13 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of operations-core, schema `medicuria_operations`): `blood_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Requests come from doctors on the wards.
- Billing (M19) says whether it is paid.
- Leads this path across modules: transfusion.

## Not built or not proven

- The hospital must enter its emergency blood rules, screening and storage rules.
- The contract covers donors, requests and the list of units only. Policies, unit actions, screening, transfusion, laboratory results and tracing have no contract yet.
- Working offline is wanted here and is not proven.
- None of the 45 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M15 |
| File stem | blood-bank |
| Issue #71 gate | `MEDICURIA_M15_ENABLED` and `MEDICURIA_M15_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m15-blood-donors-v1.yaml`, `medicuria-operations-m15-blood-requests-v1.yaml`, `medicuria-operations-m15-blood-units-v1.yaml` |
| Screens | M15-S01, M15-S02, M15-S03, M15-S04, M15-S05, M15-S06 |
| Requirement IDs (`registers/acceptance/specifications/blood-bank.json`) | M15-SPEC-LIFECYCLE, M15-UX-PERSONAS, M15-UX-WORKFLOW, M15-S01-FIELDS, M15-S01-ACTION, M15-S02-FIELDS, M15-S02-ACTION, M15-S03-FIELDS, M15-S03-ACTION, M15-S04-FIELDS, M15-S04-ACTION, M15-S05-FIELDS, M15-S05-ACTION, M15-S06-FIELDS, M15-S06-ACTION, M15-FLOW-W11, M15-PRINT-P14, M15-UX01, M15-UX02, M15-UX03, M15-UX04, M15-UX05, M15-UX06, M15-UX07, M15-UX08, M15-UX09, M15-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W11, PLATFORM-P14 |
| Other acceptance items (`registers/acceptance/modules/blood-bank.json`) | M15-LIFECYCLE, M15-GATE-FUNCTIONAL, M15-GATE-API, M15-GATE-DATABASE, M15-GATE-WEB, M15-GATE-NATIVE, M15-GATE-SECURITY, M15-GATE-RELIABILITY, M15-GATE-INTEGRATION, M15-GATE-REPORTS, M15-GATE-OPERATIONS, M15-GATE-CLINICAL |
