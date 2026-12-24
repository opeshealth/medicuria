# Nursing care

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/09-inpatient-stay.md). All modules: [module table](README.md).

## Purpose

Holds nursing assessments, care plans, ward tasks and shift handovers.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Nurse.
- The department-head tick adds this module's approval powers for: Nurse.
- Users named in the source architecture: Nurse; ward lead.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Ward nursing worklist | `/workforce/nursing/ward-nursing-worklist` | Patients, assigned nurse, acuity, tasks, overdue care and precautions | Open care plan |
| Nursing care plan | `/workforce/nursing/nursing-care-plan` | Needs, goals, interventions, frequency, responsible staff and review date | Publish care plan |
| Nursing task execution | `/workforce/nursing/nursing-task-execution` | Task, observations, completion or exception, time and escalation | Record task outcome |
| Shift handover | `/workforce/nursing/shift-handover` | Patient summary, outstanding risks, tasks, receiver and acknowledgement | Submit handover |
| Care plan review | `/workforce/nursing/care-plan-review` | Progress, unmet goals, changes and approving nurse | Approve revised plan |

## Main workflows

- Life cycle: planned → assigned → performed → reviewed; handover acknowledged; overdue work visible.
- Assess, plan, assign, perform and review; handover is complete only after receiver acknowledgement.
- A handover is complete only when the receiving nurse acknowledges it.

## Settings

Made from the settings register on 23 December 2026 (30 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m10.carePlan.secondPerson` | A care plan waits for a second person | Off | Yes |
| `m10.doctor.mayReportIncidents` | Doctors may report incidents and read their own reports (1 = yes, 0 = no) | `1` | Yes |
| `m10.doctorOwnReport.criticalResultBy` | Doctor’s report. By when: a critical result not reviewed | `AT_ONCE` | Yes |
| `m10.doctorOwnReport.incidentBy` | Doctor’s report. By when: an incident under review | `HOSPITAL_POLICY` | Yes |
| `m10.doctorOwnReport.openConsultationBy` | Doctor’s report. By when: a consultation not finished | `END_OF_SHIFT` | Yes |
| `m10.doctorOwnReport.overdueTaskBy` | Doctor’s report. By when: an overdue task | `TODAY` | Yes |
| `m10.doctorOwnReport.reviewTargetMinutes` | Doctor’s report. Results reviewed on time: within how many minutes | `60` | Yes |
| `m10.doctorOwnReport.unsignedDocumentBy` | Doctor’s report. By when: an unsigned document | `END_OF_SHIFT` | Yes |
| `m10.doctorReport.doseNotGiven` | Doses not given that are told to the doctor | `ALL` | Yes |
| `m10.doctorReport.lateLimit` | Hours after which an old dose event is no longer sent to the doctor | `24` | Yes |
| `m10.doctorReport.receiver` | Who receives what a nurse reports to the doctor | `ON_DUTY` | Yes |
| `m10.nurseScreens.dayChooser` | Nurse Reports show a day chooser | Off | Yes |
| `m10.nurseScreens.homeExtras` | Nurse My work shows Start medication round and the day chooser | Off | Yes |
| `m10.nurseScreens.rowExtras` | Nurse lists show extra row actions (Patient record, All readings) | Off | Yes |
| `m10.taskPolicies` | Nursing task policies | none (entered by the hospital) | Yes |
| `m10.taskReopen.allowedBy` | Who may reopen a nursing task already marked done | `OUTCOME_AUTHOR_OR_SUPERVISOR` | Yes |
| `m10.tasks.reminderLeadMinutes` | Minutes before a task is due that its assignee is reminded | `15` | Yes |
| `m10.tasks.reminderSweepSeconds` | How often due nursing tasks are looked for, in seconds | `60` | Yes |
| `maternity.birth.blood_loss_alert_ml` | After birth: blood loss that alerts 'Check the mother now' (mL) | `500` | Yes |
| `maternity.newborn.confirm_single_person_allowed` | Newborn record number: the midwife who checked the tag may also confirm it | On | Yes |
| `maternity.partograph.fetal_heart_high` | Partograph: highest normal fetal heart rate (beats per minute) | `160` | Yes |
| `maternity.partograph.fetal_heart_low` | Partograph: lowest normal fetal heart rate (beats per minute) | `110` | Yes |
| `maternity.partograph.max_contractions_per_10_min` | Partograph: most contractions in 10 minutes before an alert | `5` | Yes |
| `maternity.pressure.diastolic_high` | Blood pressure in pregnancy, labour and after birth: diastolic from this value warns (mmHg) | `90` | Yes |
| `maternity.pressure.systolic_high` | Blood pressure in pregnancy, labour and after birth: systolic from this value warns (mmHg) | `140` | Yes |
| `maternity.pressure.systolic_low` | Blood pressure in pregnancy, labour and after birth: systolic below this warns (mmHg) | `80` | Yes |
| `maternity.vaccine_calendar` | Vaccine calendar for children (one dose at a time) | `0` | Yes |
| `nursingWardRound.diagnosisChecks` | Checks each diagnosis brings to the ward round | `{"*": ["VITALS"]}` | No |
| `nursingWardRound.worryingAnswers` | Ward round answers that are worrying | `[{"kind": "WOUND", "field": "look", "anyOf": ["RED_SWOLLE...` | No |
| `workflowRules.nursing.handover_without_verified_shift` | A handover goes on without a published shift | On | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A nurse cannot publish her own care plan or approve her own revision | `workflowRules.nursing.care_plan_second_approval` | Off | hardcoded | Shortest real path. |
| Only staff on a published roster shift may chart, verify or hand over (also blood custody, mortuary intake, maintenance) | `workflowRules.nursing.require_published_shift` | Off (On when the roster is run in Medicuria) | hardcoded | Hospitals without rosters in Medicuria cannot chart care otherwise. |
| Nursing task verification by a different nurse | `nursing task policy requiresVerification` | Per task type | already a setting | Already in the nursing task policy. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 3 files, 152 operations, 70 with a described answer.
- Acceptance: 0 of 43 items in `registers/acceptance/modules/nursing-care.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- Charting requires a published roster shift today; hospitals that do not run rosters in Medicuria are blocked (see Settings).
- The `nursing_task.escalation_required` event has no consumer.

## Open decisions for the owner

- The partograph alert and action lines on the unmerged branch are a fixed rule; the WHO 2020 Labour Care Guide drops them. Make the rule a setting with "off" allowed, and leave it to clinical sign-off.

## Traceability

| Item | Values |
|---|---|
| Module ID | M10 |
| File stem | nursing-care |
| Issue #71 gate | `MEDICURIA_M10_ENABLED` and `MEDICURIA_M10_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-incidents-v1.json`, `medicuria-m10-nursing-v1.json`, `medicuria-maternity-v1.json` |
| Screens | M10-S01, M10-S02, M10-S03, M10-S04, M10-S05 |
| Requirement IDs (`registers/acceptance/specifications/nursing-care.json`) | M10-SPEC-LIFECYCLE, M10-UX-PERSONAS, M10-UX-WORKFLOW, M10-S01-FIELDS, M10-S01-ACTION, M10-S02-FIELDS, M10-S02-ACTION, M10-S03-FIELDS, M10-S03-ACTION, M10-S04-FIELDS, M10-S04-ACTION, M10-S05-FIELDS, M10-S05-ACTION, M10-FLOW-W06, M10-UX01, M10-UX02, M10-UX03, M10-UX04, M10-UX05, M10-UX06, M10-UX07, M10-UX08, M10-UX09, M10-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/nursing-care.json`) | M10-LIFECYCLE, M10-GATE-FUNCTIONAL, M10-GATE-API, M10-GATE-DATABASE, M10-GATE-WEB, M10-GATE-NATIVE, M10-GATE-SECURITY, M10-GATE-RELIABILITY, M10-GATE-INTEGRATION, M10-GATE-REPORTS, M10-GATE-OPERATIONS, M10-GATE-CLINICAL, M10-TASK-REOPEN, M10-INCIDENT-PRIVACY |
