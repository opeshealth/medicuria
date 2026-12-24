# Notifications

**State:** Built; not accepted. Checked against the code on 23 December 2026. No SMS provider connected. How the work goes, step by step: [workflow page](../../workflows/18-alerts.md). All modules: [module table](README.md).

## Purpose

Delivers messages and alerts to staff and patients, tracks acknowledgement separately from delivery, and escalates.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, IT administrator, Nurse.
- Users named in the source architecture: Care-team recipient; communications operator.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Notification inbox | `/workforce/notifications/notification-inbox` | Priority label, patient context when authorized, sender, sent time and acknowledgement | Open notification |
| Notification detail and acknowledgement | `/workforce/notifications/notification-detail-and-acknowledgement` | Message, source task, delivery history, acknowledgement and deadline | Acknowledge responsibility |
| Communication template and routing | `/workforce/notifications/communication-template-and-routing` | Purpose, language, approved message, channels, recipients and escalation | Submit routing change |
| Delivery failures and escalation | `/workforce/notifications/delivery-failures-and-escalation` | Attempt history, channel errors, due escalation, accountable owner and next action | Resolve delivery failure |

## Main workflows

- Life cycle: queued → delivered → acknowledged; retry/escalate/failed; delivery is not clinical acknowledgement.
- Queue and deliver, then separately track acknowledgement; critical escalation requires named clinical responsibility.
- Delivery is not clinical acknowledgement.
- Messages to outside people need the owner's yes before any real sending.

## Settings

Made from the settings register on 23 December 2026 (16 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m37.callbackKeys` | Signed delivery receipt keys | none (entered by the hospital) | Yes |
| `m37.criticalAcknowledgementNote` | Note needed to acknowledge a critical notification | `FORM` | Yes |
| `m37.doctorAlertJobs` | Jobs that answer an alert to the doctor on duty | `["JOB_DOCTOR", "JOB_SPECIALIST_DOCTOR"]` | Yes |
| `m37.doctorOnDutyRole` | Role reached by a ward nurse's Escalate when the patient has no open observation alert | `DOCTOR` | No |
| `m37.emergencyAlertRole` | Role reached by the front desk's "Alert emergency nurse" button | `EMERGENCY_NURSE` | Yes |
| `m37.escalationJobs` | Jobs told when nobody answers a critical alert in time | `["JOB_DOCTOR", "JOB_MEDICAL_DIRECTOR"]` | Yes |
| `m37.facilityPerMinute` | Messages per minute, whole hospital | `300` | Yes |
| `m37.providerShare` | Share of the provider account (messages per minute) | none (entered by the hospital) | Yes |
| `m37.recipientPerMinute` | Messages per minute, one receiver | `6` | Yes |
| `m37.reservePercent` | Kept for urgent messages (percent) | `20` | Yes |
| `m37.roleEscalationTarget` | Who is asked when nobody in a role is on duty (one person or another role) | none (entered by the hospital) | Yes |
| `m37.roleRecipients` | Roles that can receive messages, and the M02 resources whose people on shift form each role | none (entered by the hospital) | Yes |
| `m37.routineSeverities` | Routine severities | `["LOW", "MEDIUM", "ROUTINE"]` | Yes |
| `m37.settings` | Message channels and waiting times | `{"ackWindowMinutes": 30, "receiptWaitMinutes": 15, "defau...` | Yes |
| `m37.templates` | Message templates | none (entered by the hospital) | Yes |
| `m37.urgentAlertJobs` | Jobs whose holders receive every urgent clinical alert | `["JOB_HOSPITAL_DIRECTOR", "JOB_IT_ADMINISTRATOR"]` | Yes |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Missed critical result.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 2 files, 44 operations, 44 with a described answer.
- Acceptance: 0 of 38 items in `registers/acceptance/modules/notifications.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Some safety events may still have no receiver: blood reaction, bedside mismatch, nursing escalation. Imaging and laboratory alerts are sent.
- Templates and role routes must be configured per hospital.

## Open decisions for the owner

None recorded.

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
