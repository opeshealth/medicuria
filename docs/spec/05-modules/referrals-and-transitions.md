# Referrals and transitions

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Prepares referrals to other hospitals or services, records acceptance and handover, and tracks attendance.

## Who uses it

- Doctors refer. Reception, nurses and the records office send and follow up.
- Jobs with its pages in their menu: Doctor, Medical records officer, Nurse, Pharmacist, Receptionist, Specialist doctor.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor writes the referral and chooses the receiving hospital from a list. The letter names it.
- The patient's consent to share is required.
- A second person to authorise sending is off by default (`referral_second_person`).
- The answer is recorded. A refused referral returns to the doctor who sent it.
- Attendance and the reply letter close the referral. Referrals from other hospitals are recorded too.
- Printed here: referral letter.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Referral worklist | `/workforce/referrals/referral-worklist` | Patient, destination, urgency, sender, status and response deadline | Open referral |
| Referral preparation | `/workforce/referrals/referral-preparation` | Reason, summary, current treatment, attachments, recipient and disclosure basis | Send authorized referral |
| Referral acceptance review | `/workforce/referrals/referral-acceptance-review` | Clinical request, capacity, responsible receiver, acceptance or rejection reason | Record receiving decision |
| Transition handover | `/workforce/referrals/transition-handover` | Transport, clinical risks, outstanding results, receiver and acknowledgement | Confirm handover |
| Referral follow-up and closure | `/workforce/referrals/referral-follow-up-and-closure` | Attendance, returned advice, unresolved tasks and closure reason | Close reviewed referral |

Other pages in the menus: Reports.

## Settings

8 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m16.doctor.mayEscalateAnswerClose` | A doctor may make a referral urgent, answer a received referral and close a referral | `1` | on a page |
| `m16.evidence.issuers` | Authorities accepted as issuers of referral consent, receiving decision, handover and follow-up evidence | `[]` | on a page |
| `m16.evidence.maxValidityDays` | Longest validity of issued referral consent, receiving decision, handover and follow-up evidence (days) | none (the hospital enters it) | on a page |
| `m16_register_single_person_allowed` | Let one person take the second-person steps of the drawn referral registers | off | on a page |
| `referral_consent_required` | A referral needs the recorded consent proof of the patient | `0` | on a page |
| `referral_letter_on_each_row` | Print letter on each row of the doctor's referral lists | off | on a page |
| `referral_second_person` | Another person must authorise a referral before it is sent, and close it | `0` | on a page |
| `urgent_referral_answer_hours` | Urgent referral answered within (hours) | `2` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: referrals-core. Contract: 3 files, 29 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (22, in the database of referrals-core, schema `medicuria_referral`): every table.
- Sends: reminders to M37; transport cases to M25.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Consent proof comes from consent and privacy (M32).
- The letter prints on the letterhead (M31).
- Leads this path across modules: referral.

## Not built or not proven

- No other hospital is connected: letters are printed and answers are typed in.
- Drawn registers still ask for a second person unless `m16_register_single_person_allowed` is switched on.
- None of the 42 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M16 |
| File stem | referrals-and-transitions |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m16-referrals-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json`, `medicuria-referrals-registers-v1.yaml` |
| Screens | M16-S01, M16-S02, M16-S03, M16-S04, M16-S05 |
| Requirement IDs (`registers/acceptance/specifications/referrals-and-transitions.json`) | M16-SPEC-LIFECYCLE, M16-UX-PERSONAS, M16-UX-WORKFLOW, M16-S01-FIELDS, M16-S01-ACTION, M16-S02-FIELDS, M16-S02-ACTION, M16-S03-FIELDS, M16-S03-ACTION, M16-S04-FIELDS, M16-S04-ACTION, M16-S05-FIELDS, M16-S05-ACTION, M16-FLOW-W08, M16-PRINT-P09, M16-UX01, M16-UX02, M16-UX03, M16-UX04, M16-UX05, M16-UX06, M16-UX07, M16-UX08, M16-UX09, M16-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W08, PLATFORM-P09 |
| Other acceptance items (`registers/acceptance/modules/referrals-and-transitions.json`) | M16-LIFECYCLE, M16-GATE-FUNCTIONAL, M16-GATE-API, M16-GATE-DATABASE, M16-GATE-WEB, M16-GATE-NATIVE, M16-GATE-SECURITY, M16-GATE-RELIABILITY, M16-GATE-INTEGRATION, M16-GATE-REPORTS, M16-GATE-OPERATIONS, M16-GATE-CLINICAL |
