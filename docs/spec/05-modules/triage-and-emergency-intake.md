# Triage and emergency intake

**Stage: 3 Checked.** A nurse can take a waiting patient, record the complaint, allergies, vital signs and priority, sign, and send the patient to the doctor's queue; an emergency goes ahead of payment, even without a name.
**Next step to the following stage:** the medical director confirms or replaces the standard priorities, then a triage nurse receives one routine and one emergency patient without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes.

Step by step: [workflow page](../../workflows/02-queue-and-triage.md). All modules: [module table](README.md).

## What it is for

Receives walk-in and emergency patients, records the triage assessment and priority, and puts the patient in the right doctor's queue.

## Who uses it

- Triage nurses and nurses assess. Reception sees the queue. Doctors call patients from it.
- Jobs with its pages in their menu: Doctor, Medical records officer, Nurse, Pharmacist, Receptionist, Triage nurse.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Reception sends the patient to a consultation point. The nurse sees the patient waiting and opens the card.
- The consultation fee is asked when the card opens. A routine patient pays before being called (`workflowRules.triage.payment_before_consultation`, on).
- The nurse records vital signs, chooses the priority from the hospital's levels and signs. A second check of the priority is off by default (`orderFlow.triageSecondCheck`).
- Until the hospital confirms its own list, five published levels are used, so the priority reaches the doctor's queue from the first day. Triage, the doctor's queue and the control panel say "standard values, to be confirmed by the medical director" until then. The form in the control panel opens with them; once proposed and activated they are the hospital's own.
- Where the hospital switched the standard levels off (`workflowRules.triage.standard_levels_until_confirmed`), the priority stays in the triage note until a list is confirmed. The page says so, and the nurse tells the doctor.
- The patient enters the doctor's queue: emergencies first, then by priority, then by waiting time. Call next, missed call and call again are recorded.
- An emergency patient never waits for payment. Care opens at once, even without a name. The doctor on duty is alerted (`m03.emergency.arrivalAlert`).
- A patient received without a name is at once on the list of provisional identities, as "Unidentified emergency patient", so that reception completes the record.
- A patient marked as deceased gets no new arrival, ticket or place in the queue; the page says so and names where a wrong mark is corrected.
- An emergency patient pays later: at the longest after 72 hours (`m03.emergency.paysLaterHours`), and pays first again 12 hours after the doctor finished (`m03.emergency.endsAfterFinishHours`).
- If billing does not answer, the patient goes on and this is recorded (`m03.payment.whenBillingDoesNotAnswer`).
- If the arrival cannot be read, nobody can tell whether reception let the patient pay later. Where emergencies may pay later, the patient goes on, marked "to be paid"; the fee stays owed. Written, not checked.
- The emergency room has its own pages: ambulance pre-alerts, resuscitation, observation beds, shift handover and mass casualty.

## Screens

The emergency room works on `/workforce/emergency`. Reception follows the queue on `/workforce?desk=queue`.

Pages of the module:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Triage queue | `/workforce/triage/triage-queue` | Patient identifiers, arrival, priority label, wait duration, assigned staff | Start assessment |
| Emergency intake | `/workforce/triage/emergency-intake` | Provisional identity, arrival mode, presenting concern, immediate disposition | Open emergency encounter |
| Triage assessment | `/workforce/triage/triage-assessment` | Symptoms, observations with units, approved score inputs, red flags, assessment time | Submit triage assessment |
| Triage reassessment | `/workforce/triage/triage-reassessment` | Previous assessment, changed observations, reason, new approved priority | Record reassessment |
| Queue assignment and handover | `/workforce/triage/queue-assignment-and-handover` | Destination, receiving clinician, readiness, acknowledgement | Assign and request handover |

Other pages in the menus: Emergency patients, Resuscitation, Observation beds, Leaving the department, Mass casualty, New arrival.

## Settings

43 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `emergency.arrival_modes` | Emergency arrival modes (codes) | `["WALK_IN", "AMBULANCE", "PRIVATE_VEHICLE", "POLICE", "RE...` | on a page |
| `emergency.common_concerns` | Common presenting concerns offered at arrival | `[]` | on a page |
| `emergency.observation_beds` | Emergency observation beds (labels) | `["OBS 1", "OBS 2", "OBS 3", "OBS 4"]` | on a page |
| `emergency.observation_review_minutes` | Next observation review after (minutes) | `60` | on a page |
| `emergency.pre_alert_max_minutes` | Longest ambulance pre-alert delay (minutes) | `600` | on a page |
| `emergency.settings_two_person` | Emergency settings changes need a second person | on | on a page |
| `m03.acuityPolicy` | Triage acuity policy | the standard levels, not confirmed | on a page |
| `m03.checkInPoints.staffOnDutyOnly` | Check-in point team: list only staff on duty today | on | on a page |
| `m03.consultation.closeVisitAtFinish` | End the outpatient visit when the consultation is finished | off | on a page |
| `m03.consultation.followUpDays` | Days in which a return to the same consultation is proposed as a follow-up | `15` | on a page |
| `m03.consultation.holdExpiryHours` | Hours a patient waiting for payment or triage stays held for a doctor | none (the hospital enters it) | on a page |
| `m03.consultation.openTicketHours` | Hours after which an unfinished consultation no longer holds the patient | `24` | on a page |
| `m03.doctorHome.orderLookback` | Days a doctor's tests and scans are followed on "Awaiting investigations" | `30` | on a page |
| `m03.doctorHome.showAllWorkflows` | Show the "All workflows" link on the doctor's My work | off | on a page |
| `m03.emergency.arrivalAlert` | Tell the doctor on duty when an emergency patient arrives | on | on a page |
| `m03.emergency.endsAfterFinishHours` | Hours after the doctor finished until an emergency patient pays first again | `12` | on a page |
| `m03.emergency.paysLaterHours` | Hours an emergency patient is treated before paying, at the longest | `72` | on a page |
| `m03.payment.whenBillingDoesNotAnswer` | While billing does not answer, a routine patient | `CONTINUE` | at installation |
| `m03.queueDisplay.earlierCount` | Earlier numbers shown on the waiting-room display ("Earlier · Déjà appelés") | `6` | on a page |
| `m03.reception.appointmentPoints` | Check-in point of each appointment service | `[]` | on a page |
| `m03.reception.emergencyVisitBypassesPayment` | Emergency visit at reception does not wait for the cashier | on | on a page |
| `m03.reception.openArrivalHours` | Hours an unfinished arrival of the day before stays on the lists | `24` | on a page |
| `m03.triage.glucoseUnit` | Unit shown by the hospital's glucose meters | `MMOL_L` | on a page |
| `m03.triage.reassessmentAlert` | Tell the triage nurses when a waiting patient is due for a new assessment | on | on a page |
| `m03.triage.vitalRanges` | Usual ranges of vital signs by age, for example HR:0:3:100:180 (sign, from month, to month, low, high); in pregnancy: sign:PREGNANT:low:high | `[]` | on a page |
| `orderFlow.triageSecondCheck` | Second clinician sets the triage priority | off | on a page |
| `workflowRules.emergency.outcome_second_person` | Another person must confirm the outcome of an emergency case | off | on a page |
| `workflowRules.triage.emergency_handover_same_person` | The person who sent an emergency handover may also accept it | on | on a page |
| `workflowRules.triage.first_look_before_call` | First look before a routine patient is called | on | on a page |
| `workflowRules.triage.payment_before_consultation` | Payment cleared before a routine patient is called and sees the doctor | on | on a page |
| `workflowRules.triage.signed_assessment_before_consultation` | Signed triage assessment before the doctor's queue | on | on a page |
| `workflowRules.triage.triage_before_consultation` | Triage before the doctor's queue | on | on a page |
| `workflowRules.triage.standard_levels_until_confirmed` | Standard triage priorities until the hospital confirms its own | on | on a page |
| `workflowRules.triage.priority_policy_second_person` | Another person approves the triage priorities | on | on a page |
| `m03.triage.waitAttentionMinutes` | Minutes of waiting before the triage page asks for attention | `30` | on a page |
| `m03.triage.waitLateMinutes` | Minutes of waiting before the triage page shows it as late | `60` | on a page |
| `m03.queue.oldTicketHours` | Hours after which a waiting patient of an earlier day is passed over | `6` | on a page |
| `m03.queue.ownRemoveReasons` | The hospital's own reasons for taking a patient off the queue | `[]` | on a page |
| `m03.queueDisplay.callShownMinutes` | Minutes a call stays on the waiting-room screen | `15` | on a page |
| `m03.checkIn.selfPerMinute` | Self check-ins one check-in point takes in a minute | `20` | on a page |
| `m03.consultation.visitReuseHours` | Hours an open visit is continued when the patient sees a doctor again | none (the hospital enters it) | on a page |
| `m02.followUps.reasonLookbackDays` | Days the doctor's home and own report look back for the reason of a follow-up | `90` | on a page |
| `m02.followUps.lookbackDays` | Days the Missed and Done lists of the doctor's follow-ups go back | `365` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. The contract files are named under Reference.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (32, in the database of clinical-core, schema `public`): `triage_*`, `consultation_*`, `m03_*`, `medicuria_triage_open_patients`, `emergency_resuscitation_events`, `emergency_shift_handover*`, `emergency_case_events`, `emergency_settings`, `emergency_settings_*`, `emergency_pre_alert*`.
- Sends: `triage.escalation.raised`, `triage.reassessment.due`, `consultation.queue.called` to M37; `emergency.consent.not_possible` to M32.
- Receives: payment before the visit asked from M19; who is on duty asked from M24.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Uses patients (M01), encounters (M04), vital signs (M06), laboratory (M11) and imaging (M12).
- Asks billing (M19) whether the consultation is paid.
- Alerts go out through notifications (M37).

## Not built or not proven

- The standard priorities and the usual ranges of vital signs are published values. Nobody in the hospital has confirmed them: the medical director does, in the control panel.
- Under 2 years no usual range of blood pressure is supplied, because the source gives only a lowest value; the triage card says so.
- Critical limits of vital signs are hospital content: none is supplied. Until they are entered, no alert comes from a reading by itself.
- Ticket calls by SMS cannot leave the hospital: no SMS provider is connected.
- Automatic tests use invented patients; they are not hospital approval.

## Where the standard values come from

Read in the documents themselves on 2 January 2027.

| Values | Document |
|---|---|
| Five levels; a waiting patient is seen again after 15, 30, 60 and 120 minutes at levels 2 to 5. Level 1 has no time, because that patient is never left alone. | Murray M., Bullard M., Grafstein E.: Revisions to the Canadian Emergency Department Triage and Acuity Scale implementation guidelines. CJEM 2004;6(6):421-427. https://doi.org/10.1017/S1481803500009428 |
| French names of the five levels | Ordre des infirmières et infirmiers du Québec: Triage à l'urgence, lignes directrices, 2nd edition, 2019, table 1. https://www.cisssca.com/clients/CISSSCA/TriageUrgence/2510-triage-urgence-lignes-directrices-2019.pdf |
| Pulse under 2 years: 100 to 160 in the first year, 90 to 150 from 1 to 3 years | WHO: Standardized Clinical Form, reference card, Emergency Unit Form: General (no year on the card). https://cdn.who.int/media/docs/default-source/integrated-health-services-(ihs)/csy/general-scf-ref-card.pdf |
| Fast breathing under 5 years | WHO IMCI chart booklet |
| Usual ranges from 2 years | The approved drawing of the triage card |

## Done when

- [ ] The hospital has entered and approved its list of priorities, and every nurse on duty sees it in the triage card.
- [ ] A triage nurse takes a patient who has paid, records the readings, signs, and the doctor sees the patient with the readings, the allergy and the priority.
- [ ] A routine patient who has not paid cannot be called; the cashier takes the fee and the patient can then be called.
- [ ] An emergency patient without a name is received at once, nobody asks for money, and the doctor on duty gets the alert.
- [ ] A waiting patient who gets worse is assessed again and moves up in the doctor's queue.
- [ ] The queue ticket and the emergency register are printed and agree with the screen.
- [ ] Reception does not see the complaint or the vital signs, and a job without the right cannot sign a triage.
- [ ] The whole work is done once in French, and once at phone width.

## Reference

| Item | Values |
|---|---|
| Module ID | M03 |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-workflow-rules-v1.json`, `medicuria-consultation-point-places-v1.json`, `medicuria-m03-acuity-policy-v1.yaml`, `medicuria-m03-arrival-identify-v1.yaml`, `medicuria-m03-doctor-home-v1.json`, `medicuria-m03-emergency-case-events-v1.yaml`, `medicuria-m03-emergency-intake-v1.yaml`, `medicuria-m03-emergency-pre-alerts-v1.yaml`, `medicuria-m03-emergency-resuscitation-v1.yaml`, `medicuria-m03-emergency-shift-handover-v1.yaml`, `medicuria-m03-queue-annotations-v1.yaml`, `medicuria-m03-triage-restricted-v1.yaml`, `medicuria-triage-to-consultation-v1.json` |
| Screens | M03-S01, M03-S02, M03-S03, M03-S04, M03-S05 |
