# Referrals and transitions

**Stage: 3 Checked.** A doctor writes a referral to another hospital, sends it and prints the letter, then writes down the answer that hospital gives and closes the referral.

**Next step to the following stage:** a doctor of the hospital refers an invented patient, prints the letter and records the answer, without help.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Until then a letter on paper is enough.

All modules: [module table](README.md).

## What it is for

Prepares referrals to other hospitals or services, records acceptance and handover, and tracks attendance.

## Who uses it

- Doctors refer. Reception, nurses and the records office send and follow up.
- Jobs with its pages in their menu: Doctor, Medical records officer, Nurse, Pharmacist, Receptionist, Specialist doctor.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor writes the referral and chooses the receiving hospital from a list. The letter names it.
- A recorded consent of the patient is not asked by default (`referral_consent_required`, off). A consent that is given is kept, and what the privacy module refuses is never sent.
- A second person to authorise sending is off by default (`referral_second_person`).
- A hospital without Medicuria receives only the paper letter. The doctor writes its answer in the referral and closes it.
- Between two hospitals with Medicuria the answer, the handover and the attendance each need a recorded proof. The hospital first enters who may issue proofs and how long they are valid. A refused referral returns to the doctor who sent it.
- Nobody answers a referral they wrote themselves.
- Referrals from other hospitals are recorded too.
- A departure handover asks the transport desk for a vehicle (`handover_requests_transport`, on).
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

15 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `handover_requests_transport` | A departure handover asks the transport desk for a vehicle | on | on a page |
| `m16.doctor.mayEscalateAnswerClose` | A doctor may make a referral urgent, answer a received referral and close a referral | `1` | on a page |
| `m16.evidence.issuers` | Authorities accepted as issuers of referral consent, receiving decision, handover and follow-up evidence | `[]` | on a page |
| `m16.evidence.maxValidityDays` | Longest validity of issued referral consent, receiving decision, handover and follow-up evidence (days) | none (the hospital enters it) | on a page |
| `m16_register_single_person_allowed` | Let one person take the second-person steps of the drawn referral registers | off | on a page |
| `referral_consent_required` | A referral needs the recorded consent proof of the patient | `0` | on a page |
| `referral_escalation_second_person` | Another person confirms that an urgent referral alert was seen | `1` | on a page |
| `referral_form_consent_required` | Refuse the "New referral" form without the patient's recorded consent | `0` | on a page |
| `referral_letter_on_each_row` | Print letter on each row of the doctor's referral lists | off | on a page |
| `referral_reply_days_1`, `referral_reply_days_2`, `referral_reply_days_3` | The three choices of "answer wanted in" (days) | `1`, `3`, `7` | on a page |
| `referral_second_person` | Another person must authorise a referral before it is sent, and close it | `0` | on a page |
| `referral_settings_second_person` | A second person approves a change of the referral settings | `1` | on a page |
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

- The activity report counts the referrals received from hospitals on this system (2 January 2027, not yet run with a database). A patient who arrives with a paper letter is counted only when the emergency desk writes the arrival as a referral.
- No other hospital is connected: letters are printed and answers are typed in.
- Drawn registers still ask for a second person unless `m16_register_single_person_allowed` is switched on.

## Done when

- [ ] The receiving hospitals the hospital works with are on the list.
- [ ] A doctor writes a referral, chooses the hospital, and sends it.
- [ ] The referral letter prints with the hospital's letterhead, the patient, the reason and the treatment.
- [ ] The transport desk sees the request when the patient leaves by ambulance.
- [ ] The answer of the other hospital is written down, and the referral closes with it.
- [ ] An urgent referral without an answer reminds the doctor after the hours set.
- [ ] A cashier who opens the address is refused.
- [ ] The referral and its letter are done once in French.

## Codes and contracts

| Item | Values |
|---|---|
| Module ID | M16 |
| File stem | referrals-and-transitions |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m16-referrals-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json`, `medicuria-referrals-registers-v1.yaml` |
| Screens | M16-S01, M16-S02, M16-S03, M16-S04, M16-S05 |
