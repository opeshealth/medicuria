# Nursing care

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/09-inpatient-stay.md). All modules: [module table](README.md).

## What it is for

Holds nursing assessments, care plans, ward tasks, shift handovers, incident reports and maternity records.

## Who uses it

- Nurses, theatre nurses and ward managers. Every job can report an incident.
- Jobs with its pages in their menu: IT administrator, Medical records officer, Nurse, Theatre nurse, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The nurse assesses the patient and writes a care plan. A second person for the plan is off by default (`m10.carePlan.secondPerson`).
- Tasks have a time and an owner. Overdue tasks are shown and reminded. An overdue critical task is also told to the people named for the ward's escalation. A ward manager may cancel a task with a reason.
- At the end of the shift the nurse hands over. The handover is complete when the next nurse accepts it.
- A handover without a published shift is accepted and marked (`workflowRules.nursing.handover_without_verified_shift`, on). A person who is suspended, has left or has an expired licence is refused.
- Maternity covers antenatal visits, labour, birth (also several babies), the newborn, vaccines and growth. Payment before an antenatal visit or a planned birth is off by default.
- An incident is reported, reviewed and closed.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Ward nursing worklist | `/workforce/nursing/ward-nursing-worklist` | Patients, assigned nurse, acuity, tasks, overdue care and precautions | Open care plan |
| Nursing care plan | `/workforce/nursing/nursing-care-plan` | Needs, goals, interventions, frequency, responsible staff and review date | Publish care plan |
| Nursing task execution | `/workforce/nursing/nursing-task-execution` | Task, observations, completion or exception, time and escalation | Record task outcome |
| Shift handover | `/workforce/nursing/shift-handover` | Patient summary, outstanding risks, tasks, receiver and acknowledgement | Submit handover |
| Care plan review | `/workforce/nursing/care-plan-review` | Progress, unmet goals, changes and approving nurse | Approve revised plan |

Other pages in the menus: Vital signs, Doctor's orders, Samples, Inpatients, My workday, Incidents, Team & roster, Reports.

## Settings

32 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m10.carePlan.secondPerson` | A care plan waits for a second person | off | on a page |
| `m10.doctor.mayReportIncidents` | Doctors may report incidents and read their own reports (1 = yes, 0 = no) | `1` | on a page |
| `m10.doctorOwnReport.criticalResultBy` | Doctor’s report. By when: a critical result not reviewed | `AT_ONCE` | on a page |
| `m10.doctorOwnReport.incidentBy` | Doctor’s report. By when: an incident under review | `HOSPITAL_POLICY` | on a page |
| `m10.doctorOwnReport.openConsultationBy` | Doctor’s report. By when: a consultation not finished | `END_OF_SHIFT` | on a page |
| `m10.doctorOwnReport.overdueTaskBy` | Doctor’s report. By when: an overdue task | `TODAY` | on a page |
| `m10.doctorOwnReport.reviewTargetMinutes` | Doctor’s report. Results reviewed on time: within how many minutes | `60` | on a page |
| `m10.doctorOwnReport.unsignedDocumentBy` | Doctor’s report. By when: an unsigned document | `END_OF_SHIFT` | on a page |
| `m10.doctorReport.doseNotGiven` | Doses not given that are told to the doctor | `ALL` | on a page |
| `m10.doctorReport.lateLimit` | Hours after which an old dose event is no longer sent to the doctor | `24` | on a page |
| `m10.doctorReport.receiver` | Who receives what a nurse reports to the doctor | `ON_DUTY` | on a page |
| `m10.nurseScreens.dayChooser` | Nurse Reports show a day chooser | off | on a page |
| `m10.nurseScreens.homeExtras` | Nurse My work shows Start medication round and the day chooser | off | on a page |
| `m10.nurseScreens.rowExtras` | Nurse lists show extra row actions (Patient record, All readings) | off | on a page |
| `m10.taskPolicies` | Nursing task policies | none (the hospital enters it) | on a page |
| `m10.taskReopen.allowedBy` | Who may reopen a nursing task already marked done | `OUTCOME_AUTHOR_OR_SUPERVISOR` | on a page |
| `m10.tasks.reminderLeadMinutes` | Minutes before a task is due that its assignee is reminded | `15` | on a page |
| `m10.tasks.reminderSweepSeconds` | How often due nursing tasks are looked for, in seconds | `60` | at installation |
| `maternity.birth.blood_loss_alert_ml` | After birth: blood loss that alerts 'Check the mother now' (mL) | `500` | on a page |
| `maternity.newborn.confirm_single_person_allowed` | Newborn record number: the midwife who checked the tag may also confirm it | on | on a page |
| `maternity.partograph.fetal_heart_high` | Partograph: highest normal fetal heart rate (beats per minute) | `160` | on a page |
| `maternity.partograph.fetal_heart_low` | Partograph: lowest normal fetal heart rate (beats per minute) | `110` | on a page |
| `maternity.partograph.max_contractions_per_10_min` | Partograph: most contractions in 10 minutes before an alert | `5` | on a page |
| `maternity.pressure.diastolic_high` | Blood pressure in pregnancy, labour and after birth: diastolic from this value warns (mmHg) | `90` | on a page |
| `maternity.pressure.systolic_high` | Blood pressure in pregnancy, labour and after birth: systolic from this value warns (mmHg) | `140` | on a page |
| `maternity.pressure.systolic_low` | Blood pressure in pregnancy, labour and after birth: systolic below this warns (mmHg) | `80` | on a page |
| `maternity.vaccine_calendar` | Vaccine calendar for children (one dose at a time) | `0` | on a page |
| `nursingWardRound.diagnosisChecks` | Checks each diagnosis brings to the ward round | `{"*": ["VITALS"]}` | on a page |
| `nursingWardRound.worryingAnswers` | Ward round answers that are worrying | `[{"kind": "WOUND", "field": "look", "anyOf": ["RED_SWOLLE...` | on a page |
| `workflowRules.maternity.payment_before_planned_birth` | A planned birth is paid before the woman is received for it | off | on a page |
| `workflowRules.maternity.payment_before_visit` | An antenatal visit is paid before it starts | off | on a page |
| `workflowRules.nursing.handover_without_verified_shift` | A handover goes on without a published shift | on | on a page |
| `workflowRules.nursing.task_without_verified_shift` | A nursing task goes on without a published shift | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 3 files, 157 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (60, in the database of clinical-core, schema `public`): `nursing_*`, `nurse_*`, `incident_*`, `maternity_*`.
- Sends: `nursing_task.reminder_due`, `nursing_incident.reported`, `nursing_report.raised`, `nursing_theatre.case_changed` to M37; `nursing_maternity.caesarean_called` to M14.
- Receives: who is on shift asked from M24; operations moved or cancelled asked from M14 every minute.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Uses encounters (M04), medicines (M08, M09) and orders (M11, M12).
- A caesarean decided in labour is sent to theatre (M14).
- Reminders and reports to the doctor go through notifications (M37). The published shift comes from human resources (M24).

## Not built or not proven

- The vaccine calendar must be entered by the hospital.
- The partograph lines need a clinical decision by the hospital.
- None of the 43 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
