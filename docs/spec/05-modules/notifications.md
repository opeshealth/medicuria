# Notifications

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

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

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m37.settings` | Message channels and waiting times | `{"ackWindowMinutes": 30, "receiptWaitMinutes": 15, "defau...` |
| `m37.templates` | Message templates | none (entered at installation) |
| `m37.callbackKeys` | Signed delivery receipt keys | none (entered at installation) |
| `m37.reservePercent` | Kept for urgent messages (percent) | `20` |
| `m37.facilityPerMinute` | Messages per minute, whole hospital | `300` |
| `m37.recipientPerMinute` | Messages per minute, one receiver | `6` |
| `m37.routineSeverities` | Routine severities | `["LOW", "MEDIUM", "ROUTINE"]` |
| `m37.providerShare` | Share of the provider account (messages per minute) | none (entered at installation) |
| `m37.roleRecipients` | Roles that can receive messages, and the Appointments and scheduling resources whose people on shift form each role | none (entered at installation) |
| `m37.roleEscalationTarget` | Who is asked when nobody in a role is on duty (one person or another role) | none (entered at installation) |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Missed critical result.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. operations-core notifications (about 1,300 lines) plus dispatch and sweep workers, 10 migrations, contract.
- Acceptance: 0 of 38 items in `registers/acceptance/modules/notifications.json` are verified. Engineering accepted: no.

## Known gaps

- Most safety events have no consumer yet: blood reaction, bedside mismatch, imaging critical finding, nursing escalation.
- Templates and role routes must be configured per hospital.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M37 |
| File stem | notifications |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m37-notification-delivery-v1.json |
| Screens | M37-S01, M37-S02, M37-S03, M37-S04 |
| Requirement IDs (`registers/acceptance/specifications/notifications.json`) | M37-SPEC-LIFECYCLE, M37-UX-PERSONAS, M37-UX-WORKFLOW, M37-S01-FIELDS, M37-S01-ACTION, M37-S02-FIELDS, M37-S02-ACTION, M37-S03-FIELDS, M37-S03-ACTION, M37-S04-FIELDS, M37-S04-ACTION, M37-SAFETY-H05, M37-UX01, M37-UX02, M37-UX03, M37-UX04, M37-UX05, M37-UX06, M37-UX07, M37-UX08, M37-UX09, M37-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/notifications.json`) | M37-LIFECYCLE, M37-GATE-FUNCTIONAL, M37-GATE-API, M37-GATE-DATABASE, M37-GATE-WEB, M37-GATE-NATIVE, M37-GATE-SECURITY, M37-GATE-RELIABILITY, M37-GATE-INTEGRATION, M37-GATE-REPORTS, M37-GATE-OPERATIONS, M37-GATE-CLINICAL |
