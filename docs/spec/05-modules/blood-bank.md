# Blood bank

**Stage: 3 Checked.** Blood bank staff can register a donor, test and release a bag, answer a doctor's request, cross-match, reserve and issue it; two nurses check it at the bed and record the transfusion and any reaction.
**Next step to the following stage:** the head of the blood bank enters the screening, compatibility, storage and emergency rules, then the staff take one bag from donor to bedside without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Until then blood is asked for and followed on paper.

Runs only when its two installation values are set (see [quality and release](../06-quality-and-release.md)). Step by step: [workflow page](../../workflows/12-blood-bank.md). All modules: [module table](README.md).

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
- A reaction reported after the bag was finished waits on the doctor's list of open reactions like the others.
- The bedside page and the emergency releases are read again every 30 seconds. A read without an answer keeps what is shown and typed.
- A discarded bag needs a reason.
- Printed here: cross-match sheet, issue and collection sheet, transfusion record, reaction report. They are marked as working copies.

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

29 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `blood_expiry_warning_days` | Days before expiry a unit is flagged | `7` | on a page |
| `blood_bedside_needs_second_person` | The second check at the bedside is done by another person (1 = yes, 0 = no) | `1` | on a page |
| `blood_handover_needs_second_person` | A bag is handed to another person than the one who issues it (1 = yes, 0 = no) | `1` | on a page |
| `blood_lab_one_person_allowed` | One person may record and validate a blood group or a cross-match (1 = yes, 0 = no) | `0` | on a page |
| `blood_lists_need_second_person` | The lists of the blood bank are approved by another person than the one who proposed the change (1 = yes, 0 = no) | `1` | on a page |
| `blood_policy_decision_jobs` | Jobs that approve the blood bank rules | `BY_RIGHT` | on a page |
| `blood_reaction_report_days_after_end` | Days after the end of a transfusion during which a reaction can be reported | `28` | on a page |
| `blood_release_needs_second_person` | A unit is released by another person than the one who received, tested or returned it (1 = yes, 0 = no) | `1` | on a page |
| `blood_request_answer_needs_second_person` | A request is accepted or refused by another person than the one who asked (1 = yes, 0 = no) | `1` | on a page |
| `blood_request_consent_required` | Recorded transfusion consent is required before blood is requested (1 = yes, 0 = no) | `0` | on a page |
| `blood_request_max_units` | Largest number of units in one request | `20` | on a page |
| `blood_request_products` | Blood products a doctor may ask for | `["PACKED_RED_CELLS", "WHOLE_BLOOD", "PLATELETS", "PLASMA"]` | on a page |
| `blood_reservation_hold_hours` | Hours a crossmatched reservation is kept | `24` | on a page |
| `blood_review_needs_second_person` | Blood given in an emergency, and a reaction, are reviewed by another person (1 = yes, 0 = no) | `1` | on a page |
| `blood_sample_after_validity` | When a blood sample is used after its days: warn, or refuse | `WARN` | on a page |
| `blood_sample_validity_days` | Days a blood sample may be used for a group or a cross-match | `3` | on a page |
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

- Service: operations-core. Contract: 3 files, 15 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of operations-core, schema `medicuria_operations`): `blood_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Requests come from doctors on the wards.
- Billing (M19) says whether it is paid.

## Done when

- [ ] A bag is registered from its donor and stays in quarantine until its tests are recorded and a second person releases it. Before that it cannot be reserved.
- [ ] A doctor asks for blood, and the blood bank sees the right patient, product and number of bags.
- [ ] One person records the group and the cross-match and another validates them. The person who recorded them is refused.
- [ ] A bag for an outpatient who has not paid is not issued. A bag for an emergency patient is.
- [ ] Two people check the patient and the bag at the bed. A bag that does not match cannot be started.
- [ ] A reaction stops the transfusion, and the doctor and the blood bank see it.
- [ ] The issue sheet and the transfusion record are printed with the right patient, bag number and group.
- [ ] A receptionist who opens the address of the blood stock is refused. The same work is done once in French, and the bedside check once on a phone.

## Not built or not proven

- The hospital must enter its emergency blood rules, screening and storage rules.
- The contract covers donors, requests, the units and their steps, and the list of laboratory results. The rules, reading the screening and the transfusion of a unit, recording a laboratory result, open reactions and tracing have no contract yet.
- A sample older than its days gives a warning and is not refused, unless the hospital sets `blood_sample_after_validity` to refuse.
- Discarding a bag asks for a reason but not for a witness.
- No exchange of units with a national blood service.
- Working offline is wanted here and is not proven.
- Automatic tests on GitHub use fictional data; they are not hospital approval.

## In the code

| Item | Values |
|---|---|
| Module ID | M15 |
| File stem | blood-bank |
| Installation values | `MEDICURIA_M15_ENABLED` and `MEDICURIA_M15_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-operations-m15-blood-donors-v1.yaml`, `medicuria-operations-m15-blood-requests-v1.yaml`, `medicuria-operations-m15-blood-units-v1.yaml` |
