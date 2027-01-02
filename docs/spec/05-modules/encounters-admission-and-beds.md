# Encounters, admission and beds

**Stage: 3 Checked.** A doctor asks for admission, a doctor, ward manager or receptionist gives the bed, and the stay goes through rounds and transfers to a signed discharge that frees the bed once the bill is settled.

**Next step to the following stage:** a doctor, a ward manager and a cashier of the hospital take one invented patient from admission to a freed bed, without help.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. The visit the doctor opens on the first day is also kept here; beds open with the wards.

Step by step: [workflow page](../../workflows/09-inpatient-stay.md). All modules: [module table](README.md).

## What it is for

Opens visits, admits patients, assigns and moves beds, transfers between wards and discharges, with at most one patient per bed.

## Who uses it

- Doctors decide admission and discharge. A doctor, the ward manager or a receptionist gives the bed; a nurse cannot. Nurses care for the patient and hand over.
- Jobs with its pages in their menu: Dietitian, Doctor, IT administrator, Medical records officer, Nurse, Pharmacist, Radiologist, Receptionist, Specialist doctor, Surgeon, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor asks for admission. By default no second person approves it (`workflowRules.encounter.admission_second_person`). When the step is on, nobody approves their own request.
- The patient is placed in a free, clean bed in one step. A failed reservation is never shown as a bed. While the ward asks for a clean bed before reuse, a free bed still to clean is shown in the lists with these words and cannot be chosen; it can be reserved.
- Transfers and moves keep their history. By default a person who may both ask for and accept a transfer needs nobody else; otherwise the receiving ward accepts (`workflowRules.encounter.transfer_second_person`).
- Discharge has a plan, a decision and a leaving time. The bed of an unpaid inpatient is freed once the cashier is paid (`workflowRules.discharge.payment_before_bed_release`, on).
- Whoever ends a stay sees the work that is still open (laboratory, imaging, nursing tasks, theatre, blood) and chooses for each line: cancel or keep. Leaving never waits for this.
- At night the ward may let an unpaid patient leave, with a written reason (`discharge_night_release`, on). Billing sees the list.
- The list of patients who left and the admission and discharge register hold every ended stay: a confirmed outcome, and a bed freed for a discharge or a signed death.
- The ward's own page and the list of patients waiting for a bed are read again every 30 seconds.
- A doctor signs a death. There is one signed death for each patient, and a death register.
- Printed here: discharge summary, and the papers of the ward record.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Encounter worklist | `/workforce/admissions/encounter-worklist` | Patient, type, department, clinician, status and start time | Open encounter |
| Encounter overview | `/workforce/admissions/encounter-overview` | Identity banner, active problems, care team, timeline, orders and disposition | Open clinical workspace |
| Admission assessment | `/workforce/admissions/admission-assessment` | Admission reason, clinician, ward, infection precautions, payer reference | Request admission |
| Bed board | `/workforce/admissions/bed-board` | Ward, bed, availability, cleaning, isolation constraints, reservation | Reserve eligible bed |
| Transfer coordination | `/workforce/admissions/transfer-coordination` | Current and destination location, handover, outstanding tasks, receiving acceptance | Confirm accepted transfer |
| Discharge planning | `/workforce/admissions/discharge-planning` | Readiness, medications, pending results, follow-up, instructions and responsible clinician | Submit discharge plan |
| Discharge authorization | `/workforce/admissions/discharge-authorization` | Approved plan, unresolved risks, discharge time, signature | Authorize discharge |
| Ward round | `/workforce/admissions/ward-round` | The patients of the ward and the doctor's round | Write the round |

Other pages in the menus: Inpatients, Transfers, Discharges, Ward handover, Stock requests, Registers and reports, Ward settings, Tests, imaging and blood, Newborn records, Antenatal care, Labour ward, Births and newborns.

## Settings

23 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m04.wardFloor` | Floor of each ward | none (the hospital enters it) | on a page |
| `m04.wardNumber` | Number of each ward | none (the hospital enters it) | on a page |
| `m04.wardRoundFrequencyHours` | Hours between nursing rounds, per ward | none (the hospital enters it) | on a page |
| `m04.wards.cleanBeforeReuse` | A bed is cleaned before it is used again | on | on a page |
| `m04.wards.fastBreathing` | Fast breathing above (/min) | `24` | on a page |
| `m04.wards.fastPulse` | Fast pulse above (/min) | `110` | on a page |
| `m04.wards.feverTenthsC` | Fever from (tenths of °C, 380 = 38.0 °C) | `380` | on a page |
| `m04.wards.isolationWarning` | Warn when an infectious patient gets an ordinary bed | on | on a page |
| `m04.wards.leftListDays` | Days of ended stays shown on the ward Discharges page ("Left" card) | `30` | on a page |
| `m04.wards.lowSpo2` | Low oxygen below (%) | `94` | on a page |
| `m04.wards.roundHours` | Hours between nursing rounds | none until approved (4 is usual) | on a page |
| `m04.wards.slowPulse` | Slow pulse below (/min) | `50` | on a page |
| `m04.wards.shiftPlanDays` | Days ahead a nurse may be assigned to a ward or a bed | `14` | on a page |
| `m04.wards.taskLateMinutes` | A nursing task is late after (minutes) | none until approved (30 is usual) | on a page |
| `m04.wardWing` | Wing or block of each ward | none (the hospital enters it) | on a page |
| `workflowRules.admission.consent_required` | A bed is given only once consent to admission is recorded | off | on a page |
| `workflowRules.admission.ward_grant_required` | Only staff named for a ward may place patients in it | off | on a page |
| `workflowRules.discharge.payment_before_bed_release` | An unpaid inpatient's bed is freed only once the cashier is paid | on | on a page |
| `workflowRules.encounter.admission_second_person` | Another person must approve an admission | off | on a page |
| `workflowRules.encounter.outcome_second_person` | Another person must confirm how a stay ended (discharge, death) | off | on a page |
| `workflowRules.encounter.transfer_second_person` | Another person must accept a transfer to a ward | off | on a page |
| `workflowRules.ward.limits_second_person` | Another person approves the ward settings (rounds, warning limits, bed rules) | on | on a page |
| `workflowRules.ward.round_hours_second_person` | Another person confirms the hours between rounds of a ward | on | on a page |

The ward also keeps its own task rules: when a kind of task is late, who is told, and whether a second nurse checks. The rules for leaving without payment belong to [billing](billing-and-cashier.md). How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 6 files, 68 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (31, in the database of clinical-core, schema `public`): `bed_*`, `ward_*`, `admission_*`, `encounter_outcomes`, `death_confirmations`, `death_civil_registrations`, `discharge_payment_checks`, `encounter_worklist_index`, `practitioner_*`, `professional_authority_*`, `adt_ward_list_settings`, `adt_fluid_balance_entries`, `adt_stay_details`, `adt_ward_observation_settings`, `adt_discharge_plan_lines`, `adt_discharge_cancellations`. The main table of visits, notes and vital signs is shared: `medicuria_longitudinal_cases_quarantine`.
- Sends: ward, bed and diet context to M26; bed changes to its own bed list.
- Receives: payment before discharge asked from M19.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Notes (M05), medicines (M08, M09), nursing (M10), orders (M11, M12) and theatre (M14) all belong to an encounter.
- Billing (M19) charges the stay and answers whether it is paid.
- The kitchen (M26) receives ward and bed. The mortuary (M27) receives the deceased.
- Leads this path across modules: admission to discharge.

## Not built or not proven

- The hospital enters its wards and beds.
- Rounds are marked late only once the ward settings are approved.
- The reason sent with a discharge holds 400 characters; a longer summary ends there with […]. The whole text is in the note of the visit, or in the discharge plan when sent from the phone.
- Written on 2 January 2027, not yet checked on the demo: the medicines of the ward's discharge plan may hold 4,000 characters (V1700); a round note keeps the six bedside checks as "Not asked" (V1701). Rounds recorded before keep what was stored.
- No complete stay has been done by the hospital's own staff.
- Launch test repairs of 28 December 2026, written and not yet checked on the demo: the follow-up date the doctor signs reaches the ward's discharge plan; names on ward pages are also read from the staff names every member of staff may read; the Discharges row buttons no longer wrap; the tile "Discharges to authorise" opens the Discharges list.

## Done when

- [ ] A doctor asks for admission, and the patient stands under "Waiting for a bed".
- [ ] The ward manager or a receptionist gives a free, clean bed. The same bed cannot be given to a second patient.
- [ ] A patient moves to another ward; the new ward sees the patient and the old bed is free.
- [ ] The doctor signs the discharge, and the discharge summary prints with the hospital's letterhead.
- [ ] The cashier sees the unpaid stay; after the payment the bed becomes free, then waits for cleaning.
- [ ] The kitchen sees the ward and bed of a newly admitted patient.
- [ ] A nurse who tries to give a bed is refused, and nothing changes.
- [ ] The same stay is done once in French, and the bed board is read on a phone without sideways scrolling.

## Codes and contracts

| Item | Values |
|---|---|
| Module ID | M04 |
| File stem | encounters-admission-and-beds |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-death-confirmations-v1.json`, `medicuria-m04-adt-workflow-v1.json`, `medicuria-m04-bed-occupancy-v1.json`, `medicuria-m04-encounter-worklist-v1.json`, `medicuria-m04-transfer-details-v1.json`, `medicuria-m040506-restricted-v1.json` |
| Screens | M04-S01, M04-S02, M04-S03, M04-S04, M04-S05, M04-S06, M04-S07, M04-S08 |
