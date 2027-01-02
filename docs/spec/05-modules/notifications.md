# Notifications

**Stage: 3 Checked.** An urgent event reaches the people on duty in the bell and on their home page; they open it and acknowledge it, and an alert that nobody answers is repeated and passed on.
**Next step to the following stage:** a doctor and a nurse of the hospital receive, open and acknowledge one real test alert without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes

Step by step: [workflow page](../../workflows/18-alerts.md). All modules: [module table](README.md).

## Done when

- [ ] Reception presses **Alert emergency nurse**; the emergency nurse sees it within a minute and acknowledges it with a note.
- [ ] A critical laboratory value reaches the doctor who asked. Without an answer it goes to the doctors on duty.
- [ ] With no roster published, the alert still reaches the holders of the chosen jobs.
- [ ] An unanswered critical alert comes back every 10 minutes until somebody acknowledges it.
- [ ] Reading an alert does not count as acknowledging it.
- [ ] A person cannot see or acknowledge a colleague's message.
- [ ] An alert is read and acknowledged in French, on a phone.
- [ ] The IT administrator sees a message that could not be delivered and records how the person was told.

## Who uses it

Everyone has the bell. The IT administrator, the hospital director and ward managers manage who is told. The server checks the rights at every request.

## How the work goes

- A service asks for a message. It appears in the bell and on the home page, with a link to the patient or task.
- Alerts go to the people on the published roster. If nobody is on it, they go to the holders of the job. If nobody can be found, the message is held, tried again, and management is told.
- An unanswered critical alert is repeated (`m37.criticalRepeatMinutes`) and passed to the second jobs (`m37.escalationJobs`).
- A doctor's call never goes back to that doctor.
- The director and the IT administrator receive a copy of urgent alerts (`m37.urgentAlertJobs`). Their copy does not close the doctor's alert.
- A nurse who calls the doctor reads “Sent” only once the message is in somebody’s inbox. Until then the screen says that it has not arrived and to call the doctor. Reminders of one measurement stand once in each inbox, and management is told of it once.
- An alert on the screen never replaces the telephone in an emergency.

## Screens

| Screen | Address | Main action |
|---|---|---|
| Notification inbox | `/workforce/notifications/notification-inbox` | Open a message |
| Notification detail and acknowledgement | `/workforce/notifications/notification-detail-and-acknowledgement` | Acknowledge |
| Communication template and routing | `/workforce/notifications/communication-template-and-routing` | Choose who is told, and the words |
| Delivery failures and escalation | `/workforce/notifications/delivery-failures-and-escalation` | Send again, or record how the person was told |

## Settings

17 settings, changed on the settings page unless marked. How settings work: [configuration](../04-configuration.md).

| Setting | Meaning | Default |
|---|---|---|
| `m37.callbackKeys` | Signed delivery receipt keys | none (the hospital enters it) (at installation) |
| `m37.criticalAcknowledgementNote` | Note needed to acknowledge a critical notification | `FORM` |
| `m37.criticalRepeatMinutes` | Minutes before an unanswered critical alert is called again | `10` |
| `m37.doctorAlertJobs` | Jobs that answer an alert to the doctor on duty | `["JOB_DOCTOR", "JOB_SPECIALIST_DOCTOR"]` |
| `m37.doctorOnDutyRole` | Role reached by a ward nurse's Escalate when the patient has no open observation alert | `DOCTOR` |
| `m37.emergencyAlertRole` | Role reached by the front desk's "Alert emergency nurse" button | `EMERGENCY_NURSE` |
| `m37.escalationJobs` | Jobs told when nobody answers a critical alert in time | `["JOB_DOCTOR", "JOB_MEDICAL_DIRECTOR"]` |
| `m37.facilityPerMinute` | Messages per minute, whole hospital | `300` |
| `m37.providerShare` | Share of the provider account (messages per minute) | none (the hospital enters it) |
| `m37.recipientPerMinute` | Messages per minute, one receiver | `6` |
| `m37.reservePercent` | Kept for urgent messages (percent) | `20` |
| `m37.roleEscalationTarget` | Who is asked when nobody in a role is on duty (one person or another role) | none (the hospital enters it) |
| `m37.roleRecipients` | Roles that can receive messages, and the M02 resources whose people on shift form each role | none (the hospital enters it) |
| `m37.routineSeverities` | Messages treated as routine | `["LOW", "MEDIUM", "ROUTINE"]` |
| `m37.settings` | Message channels and waiting times | a starting set |
| `m37.templates` | Message templates | none (the hospital enters it) |
| `m37.urgentAlertJobs` | Jobs whose holders receive every urgent clinical alert | `["JOB_HOSPITAL_DIRECTOR", "JOB_IT_ADMINISTRATOR"]` |

Whether a second person must approve message texts and receivers: `message_texts_need_second_person` and `message_routes_need_second_person` in [facility configuration](facility-configuration.md).

## Connections

- Service: operations-core. Contract: 2 files, 50 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of operations-core, schema `medicuria_operations`): `notification_*`, `portal_sms_choices`.
- Sends: none to other modules; messages to people.
- Receives: notices from the modules named in this table; duty roster read from M24 and M02.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Results, critical values, urgent patients, incidents and reminders come from the clinical services. The roster comes from [human resources](human-resources-and-payroll.md).

## Not built or not proven

- The check that a call arrived, and one alert per person for each measurement (written 2 January 2027), are not yet run with a real database.
- Acknowledging a measurement alert on its worklist does not close its message: the message is acknowledged on its own.
- No SMS or e-mail provider is connected. Messages stay inside Medicuria.
- A phone whose app is closed receives nothing.
- Automatic alerts on measurements and laboratory values start only when the hospital has entered its critical limits.

## In the code

| Item | Values |
|---|---|
| Module ID | M37 |
| File stem | notifications |
| Contracts (`contracts/openapi/`) | `medicuria-m37-notification-delivery-v1.json`, `medicuria-m37-portal-consent-feed-v1.yaml` |
