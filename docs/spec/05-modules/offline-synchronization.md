# Offline synchronization

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Lets devices and the hospital keep working when the internet or the server is unreachable, then synchronises with explicit conflicts.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): IT administrator.
- Users named in the source architecture: Local operations; authorized reconciliation reviewer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Offline synchronization status | `/workforce/offline/offline-synchronization-status` | Local availability, owner cell, last successful sync, queued items and limits | Inspect pending changes |
| Pending changes queue | `/workforce/offline/pending-changes-queue` | Record, action, local timestamp, idempotency key, status and reason | Open pending change |
| Synchronization conflict review | `/workforce/offline/synchronization-conflict-review` | Local and authoritative versions, ownership epoch, source, differing fields and permitted resolutions | Submit reviewed resolution |
| Ownership transfer review | `/workforce/offline/ownership-transfer-review` | Source, destination, freeze state, positive fencing evidence, epoch and reconciliation | Authorize qualified transfer |
| Reconciliation history | `/workforce/offline/reconciliation-history` | Applied changes, rejected changes, reviewer, evidence and final versions | Inspect reconciled record |
| Connectivity and service interruption | `/workforce/workspace/connectivity-and-service-interruption` | Affected services, local capability, pending work, timestamps and approved downtime procedure | Open available local workflow |

## Main workflows

- Life cycle: queued → validated → applied/conflicted → reviewed → reconciled; ownership epoch enforced.
- Queue locally, validate ownership and versions, synchronize or conflict; unknown status never appears as saved centrally.
- Offline or hybrid working is the target from day one (owner, 9 December), including blood bank and specialty clinics.
- A pending command is shown as pending, never as saved centrally. No silent last-write-wins for clinical decisions.
- Cross-module journey led from here: Offline continuity.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `device_stale_minutes` | Minutes without contact before a device is shown as stale | `60` |
| `device_session_minutes` | Suggested session length when a device is registered, in minutes | `480` |
| `conflict_reasons` | Reasons for a conflict decision | `[{"code": "CLINICAL_REVIEW", "en": "Clinical review", "fr...` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A device enrolment verified by a second person before use | `workflowRules.offline.device_enrolment_second_person` | Off | hardcoded | Single-administrator sites; the device is still bound to a signed-in administrator. |
| An offline conflict resolved by someone other than the author | `workflowRules.offline.conflict_resolver_differs` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Conflicting offline records.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. offline-sync-core (about 1,350 lines), 6 migrations, contract, 2 ADRs, staff phone app offline queue.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/offline-synchronization.json` are verified. Engineering accepted: no.

## Known gaps

- Offline or hybrid working is not proven end to end.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M38 |
| File stem | offline-synchronization |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m38-offline-v1.yaml |
| Screens | M38-S01, M38-S02, M38-S03, M38-S04, M38-S05, G-S10 |
| Requirement IDs (`registers/acceptance/specifications/offline-synchronization.json`) | M38-SPEC-LIFECYCLE, M38-UX-PERSONAS, M38-UX-WORKFLOW, M38-S01-FIELDS, M38-S01-ACTION, M38-S02-FIELDS, M38-S02-ACTION, M38-S03-FIELDS, M38-S03-ACTION, M38-S04-FIELDS, M38-S04-ACTION, M38-S05-FIELDS, M38-S05-ACTION, M38-FLOW-W12, M38-SAFETY-H06, M38-UX01, M38-UX02, M38-UX03, M38-UX04, M38-UX05, M38-UX06, M38-UX07, M38-UX08, M38-UX09, M38-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T15, PLATFORM-W12, PLATFORM-H06 |
| Other acceptance items (`registers/acceptance/modules/offline-synchronization.json`) | M38-LIFECYCLE, M38-GATE-FUNCTIONAL, M38-GATE-API, M38-GATE-DATABASE, M38-GATE-WEB, M38-GATE-NATIVE, M38-GATE-SECURITY, M38-GATE-RELIABILITY, M38-GATE-INTEGRATION, M38-GATE-REPORTS, M38-GATE-OPERATIONS, M38-GATE-CLINICAL |
