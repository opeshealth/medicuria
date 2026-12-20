# Nursing care

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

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

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m10.taskPolicies` | Nursing task policies | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A nurse cannot publish her own care plan or approve her own revision | `workflowRules.nursing.care_plan_second_approval` | Off | hardcoded | Shortest real path. |
| Only staff on a published roster shift may chart, verify or hand over (also blood custody, mortuary intake, maintenance) | `workflowRules.nursing.require_published_shift` | Off (On when the roster is run in Medicuria) | hardcoded | Hospitals without rosters in Medicuria cannot chart care otherwise. |
| Nursing task verification by a different nurse | `nursing task policy requiresVerification` | Per task type | already a setting | Already in the nursing task policy. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. Nursing code (about 1,700 lines), 7 migrations, contract without response schemas.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/nursing-care.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- Charting requires a published roster shift today; hospitals that do not run rosters in Medicuria are blocked (see Settings).
- The `nursing_task.escalation_required` event has no consumer.
- Bedside charts (fluid balance, wounds, growth, immunisation, partograph) exist only on an unmerged branch, without contract, screens or permissions.

## Open decisions for the owner

- The partograph alert and action lines on the unmerged branch are a fixed rule; the WHO 2020 Labour Care Guide drops them. Make the rule a setting with "off" allowed, and leave it to clinical sign-off.

## Traceability

| Item | Values |
|---|---|
| Module ID | M10 |
| File stem | nursing-care |
| Issue #71 gate | `MEDICURIA_M10_ENABLED` and `MEDICURIA_M10_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m10-nursing-v1.json |
| Screens | M10-S01, M10-S02, M10-S03, M10-S04, M10-S05 |
| Requirement IDs (`registers/acceptance/specifications/nursing-care.json`) | M10-SPEC-LIFECYCLE, M10-UX-PERSONAS, M10-UX-WORKFLOW, M10-S01-FIELDS, M10-S01-ACTION, M10-S02-FIELDS, M10-S02-ACTION, M10-S03-FIELDS, M10-S03-ACTION, M10-S04-FIELDS, M10-S04-ACTION, M10-S05-FIELDS, M10-S05-ACTION, M10-FLOW-W06, M10-UX01, M10-UX02, M10-UX03, M10-UX04, M10-UX05, M10-UX06, M10-UX07, M10-UX08, M10-UX09, M10-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/nursing-care.json`) | M10-LIFECYCLE, M10-GATE-FUNCTIONAL, M10-GATE-API, M10-GATE-DATABASE, M10-GATE-WEB, M10-GATE-NATIVE, M10-GATE-SECURITY, M10-GATE-RELIABILITY, M10-GATE-INTEGRATION, M10-GATE-REPORTS, M10-GATE-OPERATIONS, M10-GATE-CLINICAL, M10-TASK-REOPEN, M10-INCIDENT-PRIVACY |
