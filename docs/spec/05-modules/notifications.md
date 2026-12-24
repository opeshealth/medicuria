# Notifications

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/18-alerts.md). All modules: [module table](README.md).

## What it is for

Delivers messages and alerts to staff and patients, keeps "delivered" and "acknowledged" apart, and escalates.

## Who uses it

- Everyone has the bell. Ward managers, IT and the hospital director manage alerts.
- Jobs with its pages in their menu: Blood bank scientist, Hospital director, IT administrator, Kitchen staff, Nurse, Theatre nurse, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A service asks for a message. It appears in the bell and on My work, with a link.
- Alerts go to the people on the published roster. If nobody is on it, they go to the holders of the job.
- An unanswered alert is sent a second time and escalated. It is never sent to the person who caused it.
- Reading a message is not the same as accepting it. An urgent alert needs a named person.
- Who gets which alert is set by role.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Notification inbox | `/workforce/notifications/notification-inbox` | Priority label, patient context when authorized, sender, sent time and acknowledgement | Open notification |
| Notification detail and acknowledgement | `/workforce/notifications/notification-detail-and-acknowledgement` | Message, source task, delivery history, acknowledgement and deadline | Acknowledge responsibility |
| Communication template and routing | `/workforce/notifications/communication-template-and-routing` | Purpose, language, approved message, channels, recipients and escalation | Submit routing change |
| Delivery failures and escalation | `/workforce/notifications/delivery-failures-and-escalation` | Attempt history, channel errors, due escalation, accountable owner and next action | Resolve delivery failure |

## Settings

16 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m37.callbackKeys` | Signed delivery receipt keys | none (the hospital enters it) | at installation |
| `m37.criticalAcknowledgementNote` | Note needed to acknowledge a critical notification | `FORM` | on a page |
| `m37.doctorAlertJobs` | Jobs that answer an alert to the doctor on duty | `["JOB_DOCTOR", "JOB_SPECIALIST_DOCTOR"]` | on a page |
| `m37.doctorOnDutyRole` | Role reached by a ward nurse's Escalate when the patient has no open observation alert | `DOCTOR` | on a page |
| `m37.emergencyAlertRole` | Role reached by the front desk's "Alert emergency nurse" button | `EMERGENCY_NURSE` | on a page |
| `m37.escalationJobs` | Jobs told when nobody answers a critical alert in time | `["JOB_DOCTOR", "JOB_MEDICAL_DIRECTOR"]` | on a page |
| `m37.facilityPerMinute` | Messages per minute, whole hospital | `300` | on a page |
| `m37.providerShare` | Share of the provider account (messages per minute) | none (the hospital enters it) | on a page |
| `m37.recipientPerMinute` | Messages per minute, one receiver | `6` | on a page |
| `m37.reservePercent` | Kept for urgent messages (percent) | `20` | on a page |
| `m37.roleEscalationTarget` | Who is asked when nobody in a role is on duty (one person or another role) | none (the hospital enters it) | on a page |
| `m37.roleRecipients` | Roles that can receive messages, and the M02 resources whose people on shift form each role | none (the hospital enters it) | on a page |
| `m37.routineSeverities` | Routine severities | `["LOW", "MEDIUM", "ROUTINE"]` | on a page |
| `m37.settings` | Message channels and waiting times | `{"ackWindowMinutes": 30, "receiptWaitMinutes": 15, "defau...` | on a page |
| `m37.templates` | Message templates | none (the hospital enters it) | on a page |
| `m37.urgentAlertJobs` | Jobs whose holders receive every urgent clinical alert | `["JOB_HOSPITAL_DIRECTOR", "JOB_IT_ADMINISTRATOR"]` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 2 files, 47 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of operations-core, schema `medicuria_operations`): `notification_*`, `portal_sms_choices`.
- Sends: none to other modules; messages to people.
- Receives: notices from the modules named in this table; duty roster read from M24 and M02.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Results, critical values, urgent patients, incidents and reminders come from the clinical services.
- The roster comes from human resources (M24).

## Not built or not proven

- No SMS or e-mail provider is connected. Messages stay inside Medicuria.
- Notifications on real phones are not proven.
- None of the 38 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M37 |
| File stem | notifications |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m37-notification-delivery-v1.json`, `medicuria-m37-portal-consent-feed-v1.yaml` |
| Screens | M37-S01, M37-S02, M37-S03, M37-S04 |
| Requirement IDs (`registers/acceptance/specifications/notifications.json`) | M37-SPEC-LIFECYCLE, M37-UX-PERSONAS, M37-UX-WORKFLOW, M37-S01-FIELDS, M37-S01-ACTION, M37-S02-FIELDS, M37-S02-ACTION, M37-S03-FIELDS, M37-S03-ACTION, M37-S04-FIELDS, M37-S04-ACTION, M37-SAFETY-H05, M37-UX01, M37-UX02, M37-UX03, M37-UX04, M37-UX05, M37-UX06, M37-UX07, M37-UX08, M37-UX09, M37-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/notifications.json`) | M37-LIFECYCLE, M37-GATE-FUNCTIONAL, M37-GATE-API, M37-GATE-DATABASE, M37-GATE-WEB, M37-GATE-NATIVE, M37-GATE-SECURITY, M37-GATE-RELIABILITY, M37-GATE-INTEGRATION, M37-GATE-REPORTS, M37-GATE-OPERATIONS, M37-GATE-CLINICAL |
