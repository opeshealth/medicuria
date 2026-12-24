# Blood bank

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Emergency blood rules are entered by the hospital. How the work goes, step by step: [workflow page](../../workflows/12-blood-bank.md). All modules: [module table](README.md).

## Purpose

Registers and screens blood units, keeps inventory, crossmatches, issues units and records bedside checks, transfusion and reactions.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Blood bank scientist, Doctor, Nurse.
- The department-head tick adds this module's approval powers for: Blood bank scientist.
- Users named in the source architecture: Blood bank staff; authorized transfusion clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Blood unit inventory | `/workforce/blood-bank/blood-unit-inventory` | Unit identifier, product, group, status, expiry and storage | Open blood unit |
| Blood unit intake and screening | `/workforce/blood-bank/blood-unit-intake-and-screening` | Origin, collection, component, screening results, quarantine and reviewer | Submit screening review |
| Compatibility and reservation | `/workforce/blood-bank/compatibility-and-reservation` | Patient, request, samples, compatibility results, selected unit and expiry | Reserve compatible unit |
| Blood unit issue and return | `/workforce/blood-bank/blood-unit-issue-and-return` | Unit, patient, issue time, custody, transport and return condition | Record unit movement |
| Bedside transfusion verification | `/workforce/blood-bank/bedside-transfusion-verification` | Patient identifiers, unit ID, product, prescription, compatibility and witness | Confirm transfusion checks |
| Transfusion monitoring and reaction | `/workforce/blood-bank/transfusion-monitoring-and-reaction` | Start and finish, observations, volume, suspected reaction and escalation | Record transfusion outcome |

## Main workflows

- Life cycle: collected/received → screened → available → reserved → issued → administered/returned/discarded; patient/unit traceability.
- Register unit, screen, inventory, crossmatch, reserve and issue; bedside identity and unit checks precede administration; reactions trigger escalation.
- In go-live scope, including offline or hybrid working (owner, 9 December).
- Cross-module journey led from here: Transfusion.
- Printed output owned here: transfusion record.

## Settings

Made from the settings register on 23 December 2026 (16 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `blood_expiry_warning_days` | Days before expiry a unit is flagged | `7` | Yes |
| `blood_lab_one_person_allowed` | One person may record and validate a blood group or a cross-match (1 = yes, 0 = no) | `0` | Yes |
| `blood_request_consent_required` | Recorded transfusion consent is required before blood is requested (1 = yes, 0 = no) | `0` | Yes |
| `blood_reservation_hold_hours` | Hours a crossmatched reservation is kept | `24` | Yes |
| `blood_screening_tests_required` | Screening tests every unit needs before release | `["HIV", "HBSAG", "HCV", "SYPHILIS"]` | Yes |
| `blood_shelf_life_days_plasma` | Shelf life of frozen plasma, in days from collection | `365` | Yes |
| `blood_shelf_life_days_platelets` | Shelf life of platelets, in days from collection | `5` | Yes |
| `blood_shelf_life_days_red_cells` | Shelf life of red cells, in days from collection | `42` | Yes |
| `blood_shelf_life_days_whole_blood` | Shelf life of whole blood, in days from collection | `35` | Yes |
| `donor_max_age_years` | Oldest age at which a blood donor may give | `65` | Yes |
| `donor_min_age_years` | Youngest age at which a blood donor may give | `18` | Yes |
| `donor_min_haemoglobin_female_g_l` | Lowest haemoglobin (g/L) for a female donor | `120` | Yes |
| `donor_min_haemoglobin_male_g_l` | Lowest haemoglobin (g/L) for a male donor | `130` | Yes |
| `m15.compat` | Blood compatibility policy | none (entered by the hospital) | Yes |
| `m15.screening` | Blood screening policy | none (entered by the hospital) | Yes |
| `m15.storage` | Approved blood storage locations | none (entered by the hospital) | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Number of bedside checks before a transfusion | `workflowRules.blood.bedside_checks_required` | 2 (1 allowed) | hardcoded (count fixed at 2) | WHO/BSH standard is two; BSH 2017 allows one with electronic identification. |
| Screening review independent of intake and result recorders | `workflowRules.blood.screening_review_independent` | On | hardcoded | Patient safety. |
| A returned unit reviewed by a second person | `workflowRules.blood.return_review_second_person` | Off | hardcoded | Shortest real path. |
| A transfusion reaction reviewed by someone other than the reporter | `workflowRules.blood.reaction_review_independent` | On | hardcoded | Haemovigilance practice. |
| Grouping and crossmatch results checked by a second person | `workflowRules.blood.lab_result_second_check` | On | hardcoded | Grouping and crossmatch errors kill. |

Refuses until configured (installation must supply a value):

- No screening, storage or compatibility policy: blood bank refuses. The installation supplies: clinical: starting template marked not approved; blood bank scientist approves.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 3 files, 12 operations, 12 with a described answer.
- Acceptance: 0 of 45 items in `registers/acceptance/modules/blood-bank.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- The contract covers donors, requests and units only.
- Transfusion-reaction and bedside-mismatch events have no consumer.
- Independent clinical review outstanding.

## Open decisions for the owner

None recorded.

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
