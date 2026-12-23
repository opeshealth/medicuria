# Triage and emergency intake

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/02-queue-and-triage.md). All modules: [module table](README.md).

## Purpose

Receives walk-in and emergency patients, records the triage assessment and priority, and puts the patient in the right doctor's queue.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Triage nurse.
- Users named in the source architecture: Triage nurse; emergency clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Triage queue | `/workforce/triage/triage-queue` | Patient identifiers, arrival, priority label, wait duration, assigned staff | Start assessment |
| Emergency intake | `/workforce/triage/emergency-intake` | Provisional identity, arrival mode, presenting concern, immediate disposition | Open emergency encounter |
| Triage assessment | `/workforce/triage/triage-assessment` | Symptoms, observations with units, approved score inputs, red flags, assessment time | Submit triage assessment |
| Triage reassessment | `/workforce/triage/triage-reassessment` | Previous assessment, changed observations, reason, new approved priority | Record reassessment |
| Queue assignment and handover | `/workforce/triage/queue-assignment-and-handover` | Destination, receiving clinician, readiness, acknowledgement | Assign and request handover |

## Main workflows

- Life cycle: waiting → assessed → prioritized → assigned → handed-over; reassessment/escalation; priority rules clinically approved.
- Identify patient or create provisional identity, assess, assign approved priority, hand over; reassessment and overdue escalation remain explicit.
- This is the owner's first delivery: triage, then the doctor's queue, then the consultation, proven end to end before other workflows expand.
- Routine patients follow the hospital's triage rules (triage first, signed assessment, first look, payment cleared); each rule is a setting. Emergency patients never wait for payment.
- Priority (acuity) rules come from an approved acuity policy, which is hospital content.
- QR self check-in feeds this queue (see Patient registration).

## Settings

Made from the settings register on 23 December 2026 (32 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `emergency.arrival_modes` | Emergency arrival modes (codes) | `["WALK_IN", "AMBULANCE", "PRIVATE_VEHICLE", "POLICE", "RE...` | Yes |
| `emergency.common_concerns` | Common presenting concerns offered at arrival | `[]` | Yes |
| `emergency.observation_beds` | Emergency observation beds (labels) | `["OBS 1", "OBS 2", "OBS 3", "OBS 4"]` | Yes |
| `emergency.observation_review_minutes` | Next observation review after (minutes) | `60` | Yes |
| `emergency.pre_alert_max_minutes` | Longest ambulance pre-alert delay (minutes) | `600` | Yes |
| `emergency.settings_two_person` | Emergency settings changes need a second person | On | Yes |
| `m03.acuityPolicy` | Triage acuity policy | none (entered by the hospital) | No |
| `m03.checkInPoints.staffOnDutyOnly` | Check-in point team: list only staff on duty today | On | Yes |
| `m03.consultation.closeVisitAtFinish` | End the outpatient visit when the consultation is finished | Off | Yes |
| `m03.consultation.followUpDays` | Days in which a return to the same consultation is proposed as a follow-up | `15` | Yes |
| `m03.consultation.holdExpiryHours` | Hours a patient waiting for payment or triage stays held for a doctor | none (entered by the hospital) | Yes |
| `m03.consultation.openTicketHours` | Hours after which an unfinished consultation no longer holds the patient | `24` | Yes |
| `m03.doctorHome.orderLookback` | Days a doctor's tests and scans are followed on "Awaiting investigations" | `30` | Yes |
| `m03.doctorHome.showAllWorkflows` | Show the "All workflows" link on the doctor's My work | Off | Yes |
| `m03.emergency.arrivalAlert` | Tell the doctor on duty when an emergency patient arrives | On | Yes |
| `m03.emergency.endsAfterFinishHours` | Hours after the doctor finished until an emergency patient pays first again | `12` | Yes |
| `m03.emergency.paysLaterHours` | Hours an emergency patient is treated before paying, at the longest | `72` | Yes |
| `m03.payment.whenBillingDoesNotAnswer` | While billing does not answer, a routine patient | `CONTINUE` | Yes |
| `m03.queueDisplay.earlierCount` | Earlier numbers shown on the waiting-room display ("Earlier · Déjà appelés") | `6` | Yes |
| `m03.reception.appointmentPoints` | Check-in point of each appointment service | `[]` | Yes |
| `m03.reception.emergencyVisitBypassesPayment` | Emergency visit at reception does not wait for the cashier | On | Yes |
| `m03.reception.openArrivalHours` | Hours an unfinished arrival of the day before stays on the lists | `24` | Yes |
| `m03.triage.glucoseUnit` | Unit shown by the hospital's glucose meters | `MMOL_L` | Yes |
| `m03.triage.reassessmentAlert` | Tell the triage nurses when a waiting patient is due for a new assessment | On | Yes |
| `m03.triage.vitalRanges` | Usual ranges of vital signs by age, for example HR:0:3:100:180 (sign, from month, to month, low, high); in pregnancy: sign:PREGNANT:low:high | `[]` | Yes |
| `orderFlow.triageSecondCheck` | Second clinician sets the triage priority | Off | Yes |
| `workflowRules.emergency.outcome_second_person` | Another person must confirm the outcome of an emergency case | Off | Yes |
| `workflowRules.triage.emergency_handover_same_person` | The person who sent an emergency handover may also accept it | On | Yes |
| `workflowRules.triage.first_look_before_call` | First look before a routine patient is called | On | Yes |
| `workflowRules.triage.payment_before_consultation` | Payment cleared before a routine patient is called and sees the doctor | On | Yes |
| `workflowRules.triage.signed_assessment_before_consultation` | Signed triage assessment before the doctor's queue | On | Yes |
| `workflowRules.triage.triage_before_consultation` | Triage before the doctor's queue | On | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Triage before the doctor's queue | `workflowRules.triage.triage_before_consultation` | On | already a setting | Owner's first workflow (12 Dec). |
| Signed triage assessment before the doctor's queue | `workflowRules.triage.signed_assessment_before_consultation` | On | already a setting | Owner's first workflow (12 Dec). |
| First look before a routine patient is called | `workflowRules.triage.first_look_before_call` | On | already a setting | Owner's first workflow (12 Dec). |
| Payment cleared before a routine patient sees the doctor (emergency never waits) | `workflowRules.triage.payment_before_consultation` | On | already a setting | Approved routine-payment rule; emergency bypass is fixed. |
| A second clinician sets the triage priority | `orderFlow.triageSecondCheck` | Off | already a setting | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 13 files, 66 operations, 62 with a described answer.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/triage-and-emergency-intake.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Refusal for another facility is proven in database tests only, not in the browser.
- About 25 clinical-core routes (queue calls, arrivals, nurse assignments) have no contract.
- The triage queue makes one consent, decrypt and billing call per patient on each read; the plan adds a small read model.

## Open decisions for the owner

None recorded.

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
