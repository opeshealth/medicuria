# Triage and emergency intake

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/02-queue-and-triage.md). All modules: [module table](README.md).

## What it is for

Receives walk-in and emergency patients, records the triage assessment and priority, and puts the patient in the right doctor's queue.

## Who uses it

- Triage nurses and nurses assess. Reception sees the queue. Doctors call patients from it.
- Jobs with its pages in their menu: Doctor, Medical records officer, Nurse, Pharmacist, Receptionist, Triage nurse.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Reception sends the patient to a consultation point. The nurse sees the patient waiting and opens the card.
- The consultation fee is asked when the card opens. A routine patient pays before being called (`workflowRules.triage.payment_before_consultation`, on).
- The nurse records vital signs, chooses the priority from the hospital's approved levels and signs. A second check of the priority is off by default (`orderFlow.triageSecondCheck`).
- The patient enters the doctor's queue. Call next, missed call and call again are recorded.
- An emergency patient never waits for payment. Care opens at once, even without a name. The doctor on duty is alerted (`m03.emergency.arrivalAlert`).
- An emergency patient pays later: at the longest after 72 hours (`m03.emergency.paysLaterHours`), and pays first again 12 hours after the doctor finished (`m03.emergency.endsAfterFinishHours`).
- If billing does not answer, the patient goes on and this is recorded (`m03.payment.whenBillingDoesNotAnswer`).
- The emergency room has its own pages: ambulance pre-alerts, resuscitation, observation beds, shift handover and mass casualty.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Triage queue | `/workforce/triage/triage-queue` | Patient identifiers, arrival, priority label, wait duration, assigned staff | Start assessment |
| Emergency intake | `/workforce/triage/emergency-intake` | Provisional identity, arrival mode, presenting concern, immediate disposition | Open emergency encounter |
| Triage assessment | `/workforce/triage/triage-assessment` | Symptoms, observations with units, approved score inputs, red flags, assessment time | Submit triage assessment |
| Triage reassessment | `/workforce/triage/triage-reassessment` | Previous assessment, changed observations, reason, new approved priority | Record reassessment |
| Queue assignment and handover | `/workforce/triage/queue-assignment-and-handover` | Destination, receiving clinician, readiness, acknowledgement | Assign and request handover |

Other pages in the menus: Emergency patients, Resuscitation, Observation beds, Leaving the department, Mass casualty, New arrival.

## Settings

32 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `emergency.arrival_modes` | Emergency arrival modes (codes) | `["WALK_IN", "AMBULANCE", "PRIVATE_VEHICLE", "POLICE", "RE...` | on a page |
| `emergency.common_concerns` | Common presenting concerns offered at arrival | `[]` | on a page |
| `emergency.observation_beds` | Emergency observation beds (labels) | `["OBS 1", "OBS 2", "OBS 3", "OBS 4"]` | on a page |
| `emergency.observation_review_minutes` | Next observation review after (minutes) | `60` | on a page |
| `emergency.pre_alert_max_minutes` | Longest ambulance pre-alert delay (minutes) | `600` | on a page |
| `emergency.settings_two_person` | Emergency settings changes need a second person | on | on a page |
| `m03.acuityPolicy` | Triage acuity policy | none (the hospital enters it) | on a page |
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

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 13 files, 67 operations.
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

- The priority levels are hospital content: the hospital enters and approves them.
- The path from triage to consultation is tested in a browser with fictional patients. It is not proven in hospital use.
- None of the 41 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M03 |
| File stem | triage-and-emergency-intake |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-workflow-rules-v1.json`, `medicuria-consultation-point-places-v1.json`, `medicuria-m03-acuity-policy-v1.yaml`, `medicuria-m03-arrival-identify-v1.yaml`, `medicuria-m03-doctor-home-v1.json`, `medicuria-m03-emergency-case-events-v1.yaml`, `medicuria-m03-emergency-intake-v1.yaml`, `medicuria-m03-emergency-pre-alerts-v1.yaml`, `medicuria-m03-emergency-resuscitation-v1.yaml`, `medicuria-m03-emergency-shift-handover-v1.yaml`, `medicuria-m03-queue-annotations-v1.yaml`, `medicuria-m03-triage-restricted-v1.yaml`, `medicuria-triage-to-consultation-v1.json` |
| Screens | M03-S01, M03-S02, M03-S03, M03-S04, M03-S05 |
| Requirement IDs (`registers/acceptance/specifications/triage-and-emergency-intake.json`) | M03-SPEC-LIFECYCLE, M03-UX-PERSONAS, M03-UX-WORKFLOW, M03-S01-FIELDS, M03-S01-ACTION, M03-S02-FIELDS, M03-S02-ACTION, M03-S03-FIELDS, M03-S03-ACTION, M03-S04-FIELDS, M03-S04-ACTION, M03-S05-FIELDS, M03-S05-ACTION, M03-FLOW-W01, M03-UX01, M03-UX02, M03-UX03, M03-UX04, M03-UX05, M03-UX06, M03-UX07, M03-UX08, M03-UX09, M03-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/triage-and-emergency-intake.json`) | M03-LIFECYCLE, M03-GATE-FUNCTIONAL, M03-GATE-API, M03-GATE-DATABASE, M03-GATE-WEB, M03-GATE-NATIVE, M03-GATE-SECURITY, M03-GATE-RELIABILITY, M03-GATE-INTEGRATION, M03-GATE-REPORTS, M03-GATE-OPERATIONS, M03-GATE-CLINICAL |
