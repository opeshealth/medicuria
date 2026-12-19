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

## Design note (2026-12-19): device provenance at capture, for "Device readings must be verified"

**Status:** built 2026-12-19 in the backend and web proxy (capture takes an optional `device`, not a typed `source`: a typed `DEVICE_VERIFIED` claim would need the registry proof at capture). Still open: the bedside and device screens do not send `device` yet. Tracker: `BLK-M06-DEVICE-HOLD-AT-CAPTURE` in `registers/blockers.json`.

**Problem.** The facility setting `observation.device_readings_must_be_verified` (V1061, default off) is stored, audited and stamped by the database on every `observation_quarantine` row, but it has no effect on capture. A capture command (`observation.capture_numeric|text|categorical|correction`) carries only `observationId, code, unit, value, measuredAt`. Device provenance arrives later through separate commands (`observation.attach_device`, `observation.attach_source` with `DEVICE_*`), after the capture has been admitted. At the admission point (`ObservationAdmissionGuard.evaluate`, called by `LongitudinalAuthenticatedGateway`) nothing says the reading came from a device, so no hold can be placed there.

**Chosen option (option 1): an optional source on the capture.**
- Add an optional `source` input to the capture commands, with the same typed values as `attach_source`: `DEVICE_VERIFIED[:detail]`, `MANUAL_ENTRY`, `PATIENT_REPORTED`. Optionally add `device`, under the same rules as `attach_device`.
  - `ObservationActions.validateExact` gains these as optional keys.
  - `capture()` sets `evidence-source` and `device` exactly as the attach commands do.
  - The attach commands stay, for back-filling.
- In `ObservationAdmissionGuard.evaluate`: when the capture's source is `DEVICE_*` and the facility setting is on (read through a new `PolicySource`-style port backed by `observation_device_verification_required(tenant, facility)`), return `QUARANTINE` with reason `DEVICE_READING_UNVERIFIED`. This uses the existing path: sealed payload, resolved by a different person, then re-entered once through `ObservationReentryService`.
- `QuarantineRequest` accepts a null `policyId` for this reason. The column is already nullable.
- The database keeps the final word: the V1061 CHECK accepts `DEVICE_READING_UNVERIFIED` only on rows stamped while the setting was on.
- Contract first. Update `medicuria-longitudinal` capture schemas, the M06 contract and the bedside/device screens that send the source.
- Tests:
  - unit test in `ObservationAdmissionGuard` for setting on and off, with a device source and with a manual source;
  - PostgreSQL test: a hold is accepted when the setting is on and refused by the CHECK when it is off;
  - web test: the source is passed through.

**Rejected option 2.** Moving the observation to `PENDING` on `attach_device` would change the state machine: `mutable()` requires `CAPTURED`, so a later `attach_source` would break. It would also bypass the existing quarantine and re-entry review.
