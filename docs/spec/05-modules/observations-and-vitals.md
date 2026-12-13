# Observations and vitals

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Captures vital signs and other measurements with units, time and source, flags implausible values and raises early-warning alerts.

## Who uses it

- No old demo account was specific to this module; staff reach it through their own jobs.
- Users named in the source architecture: Nurse; clinician; verified device reviewer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Observation capture | `/workforce/observations/observation-capture` | Type, value, unit, measurement time, method, source, patient and encounter | Record observation |
| Observation verification queue | `/workforce/observations/observation-verification-queue` | Unverified values, source, unit mismatch and plausibility flags | Review measurement |
| Observation verification | `/workforce/observations/observation-verification` | Raw and normalized value, device association, source time, reviewer | Verify observation |
| Longitudinal measurements | `/workforce/observations/longitudinal-measurements` | Values, units, reference intervals, gaps, corrections and time range | Inspect selected measurement |
| Observation correction | `/workforce/observations/observation-correction` | Original value, corrected value, reason and verification | Submit correction |

## Main workflows

- Life cycle: captured → verified → corrected; invalidated branch; units/time/source retained.
- Capture measurement and provenance, verify, then publish; suspect device values need review; corrections retain original values.
- Corrections keep the original value. Suspect device values need review before use.
- Vitals are captured during triage in the first workflow.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m06.observationPolicy` | Observation plausibility policy | none (entered at installation) |
| `m06.onDutyRole` | On-duty team (Notifications role) | `"M06_ON_DUTY_TEAM"` |
| `m06.alertTemplate` | Notifications message template | `"M06_CRITICAL_OBSERVATION"` |
| `m06.reminderMinutes` | Minutes before an open alert is sent again | `15` |
| `m06.retryMaxSeconds` | Longest wait between delivery attempts, in seconds | `120` |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A quarantined observation is resolved by a second person | `workflowRules.observations.quarantine_second_person` | Off | hardcoded | Shortest real path. |
| An early-warning alert is acknowledged by someone other than the nurse who raised it | `workflowRules.observations.ack_differs_from_raiser` | Off | hardcoded | The raising nurse often escalates. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. Observation code (about 1,200 lines), 4 migrations, governance contract.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/observations-and-vitals.json` are verified. Engineering accepted: no.

## Known gaps

- Alerts depend on a notification template and an on-duty role being configured.
- Quarantine resolution and alert acknowledgement are hardcoded second-person rules (see Settings).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M06 |
| File stem | observations-and-vitals |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m040506-restricted-v1.json, medicuria-m06-observation-governance-v1.json |
| Screens | M06-S01, M06-S02, M06-S03, M06-S04, M06-S05 |
| Requirement IDs (`registers/acceptance/specifications/observations-and-vitals.json`) | M06-SPEC-LIFECYCLE, M06-UX-PERSONAS, M06-UX-WORKFLOW, M06-S01-FIELDS, M06-S01-ACTION, M06-S02-FIELDS, M06-S02-ACTION, M06-S03-FIELDS, M06-S03-ACTION, M06-S04-FIELDS, M06-S04-ACTION, M06-S05-FIELDS, M06-S05-ACTION, M06-UX01, M06-UX02, M06-UX03, M06-UX04, M06-UX05, M06-UX06, M06-UX07, M06-UX08, M06-UX09, M06-UX10, M06-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/observations-and-vitals.json`) | M06-LIFECYCLE, M06-GATE-FUNCTIONAL, M06-GATE-API, M06-GATE-DATABASE, M06-GATE-WEB, M06-GATE-NATIVE, M06-GATE-SECURITY, M06-GATE-RELIABILITY, M06-GATE-INTEGRATION, M06-GATE-REPORTS, M06-GATE-OPERATIONS, M06-GATE-CLINICAL |
