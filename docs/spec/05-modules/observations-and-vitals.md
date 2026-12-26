# Observations and vitals

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/02-queue-and-triage.md). All modules: [module table](README.md).

## What it is for

Captures vital signs and other measurements with units, time and source, flags implausible values and raises early-warning alerts.

## Who uses it

- Nurses and triage nurses record. Doctors, ward managers and pharmacists read.
- Jobs with its pages in their menu: Doctor, Nurse, Pharmacist, Specialist doctor, Triage nurse, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The nurse enters the values at triage, on the ward or from a paper sheet filled during a power cut.
- Implausible values are refused or held. Critical limits can differ by age.
- A critical value raises an alert that somebody must acknowledge.
- A correction keeps the first value and says who changed it.
- A second person for checking or for limits is off by default (`workflowRules.observation.verification_second_person`, `workflowRules.observation.policy_second_person`).
- Trends are shown as charts in the patient's record.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Observation capture | `/workforce/observations/observation-capture` | Type, value, unit, measurement time, method, source, patient and encounter | Record observation |
| Observation verification queue | `/workforce/observations/observation-verification-queue` | Unverified values, source, unit mismatch and plausibility flags | Review measurement |
| Observation verification | `/workforce/observations/observation-verification` | Raw and normalized value, device association, source time, reviewer | Verify observation |
| Longitudinal measurements | `/workforce/observations/longitudinal-measurements` | Values, units, reference intervals, gaps, corrections and time range | Inspect selected measurement |
| Observation correction | `/workforce/observations/observation-correction` | Original value, corrected value, reason and verification | Submit correction |

## Settings

10 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m06.alertTemplate` | M37 message template | `M06_CRITICAL_OBSERVATION` | on a page |
| `m06.observationPolicy` | Observation plausibility policy | none (the hospital enters it) | on a page |
| `m06.onDutyRole` | On-duty team (M37 role) | `M06_ON_DUTY_TEAM` | on a page |
| `m06.reminderMinutes` | Minutes before an open alert is sent again | `15` | on a page |
| `m06.retryMaxSeconds` | Longest wait between delivery attempts, in seconds | `120` | on a page |
| `observation.device_readings_must_be_verified` | Device readings must be verified | off | on a page |
| `observation.device_verification.second_person` | A change of the device-reading rule needs a second person | off | on a page |
| `workflowRules.observation.alert_second_person` | Another person must acknowledge a critical measurement | off | on a page |
| `workflowRules.observation.policy_second_person` | Another person must approve a critical limit | off | on a page |
| `workflowRules.observation.verification_second_person` | Another person must verify a measurement | off | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 2 files, 28 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (7, in the database of clinical-core, schema `public`): `observation*`. The main table of visits, notes and vital signs is shared: `medicuria_longitudinal_cases_quarantine`.
- Sends: `observation.alert.raised`, `observation.alert.escalated` to M37.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Read by triage (M03), the consultation (M05), nursing (M10) and theatre.
- Alerts go out through notifications (M37).
- Devices (M36) can supply readings.

## Not built or not proven

- The hospital must enter its critical limits.
- A device reading can be held until it is verified (`observation.device_readings_must_be_verified`, off). The service supports this, but the bedside and device screens do not send the device yet (`BLK-M06-DEVICE-HOLD-AT-CAPTURE` in `registers/blockers.json`).
- No real monitor has been connected.
- None of the 41 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M06 |
| File stem | observations-and-vitals |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m040506-restricted-v1.json`, `medicuria-m06-observation-governance-v1.json` |
| Screens | M06-S01, M06-S02, M06-S03, M06-S04, M06-S05 |
| Requirement IDs (`registers/acceptance/specifications/observations-and-vitals.json`) | M06-SPEC-LIFECYCLE, M06-UX-PERSONAS, M06-UX-WORKFLOW, M06-S01-FIELDS, M06-S01-ACTION, M06-S02-FIELDS, M06-S02-ACTION, M06-S03-FIELDS, M06-S03-ACTION, M06-S04-FIELDS, M06-S04-ACTION, M06-S05-FIELDS, M06-S05-ACTION, M06-UX01, M06-UX02, M06-UX03, M06-UX04, M06-UX05, M06-UX06, M06-UX07, M06-UX08, M06-UX09, M06-UX10, M06-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/observations-and-vitals.json`) | M06-LIFECYCLE, M06-GATE-FUNCTIONAL, M06-GATE-API, M06-GATE-DATABASE, M06-GATE-WEB, M06-GATE-NATIVE, M06-GATE-SECURITY, M06-GATE-RELIABILITY, M06-GATE-INTEGRATION, M06-GATE-REPORTS, M06-GATE-OPERATIONS, M06-GATE-CLINICAL |
