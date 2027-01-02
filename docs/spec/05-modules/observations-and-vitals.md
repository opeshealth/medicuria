# Observations and vitals

**Stage: 3 Checked.** A nurse records the vital signs at triage or on the ward, the doctor sees them in the record and as a chart, and a value beyond the hospital's limits raises an alert that somebody must acknowledge.

**Next step to the following stage:** a triage nurse of the hospital records the vital signs of an invented patient and the doctor reads them, without help.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes, at triage. Until the critical limits are in force no alert comes by itself: the nurse calls the doctor.

Step by step: [workflow page](../../workflows/02-queue-and-triage.md). All modules: [module table](README.md).

## What it is for

Captures vital signs and other measurements with units, time and source, flags implausible values and raises early-warning alerts.

## Who uses it

- Nurses and triage nurses record. Doctors, ward managers and pharmacists read.
- Jobs with its pages in their menu: Doctor, Nurse, Pharmacist, Specialist doctor, Triage nurse, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The nurse enters the values at triage, on the ward or from a paper sheet filled during a power cut.
- A value no living person has (a temperature of 50 °C) is refused on every form, and by the service whatever sent it (`impossible_value`). One rule holds these bounds, `PossibleVitals`; they are fixed and wide, and separate from the limits of the hospital below. In the ward round, a value that is possible but unusual asks for a second press of Save. Written on 2 January 2027, not yet checked on the demo.
- A value beyond the limits the hospital has entered is held back, once the hospital has entered those limits. Somebody else then releases or discards it (`workflowRules.observation.held_second_person`, on).
- A critical value raises an alert that somebody must acknowledge, once the hospital has entered its critical limits. They can differ by age. None is in force until the hospital approves it.
- Published limits are offered on the page of the measurement rules, with their source: pulse and breathing for adults (12 years and over) and for children under 1, 1 to 4 and 5 to 11 years, temperature and oxygen for every age. One person sends the chosen lines and another one activates them (`workflowRules.observation.standard_limit_second_person`, on). A measurement the hospital has, or had, its own limit for is not offered.
- Source, read on 2 January 2027: World Health Organization, International Committee of the Red Cross and Médecins Sans Frontières, Interagency Integrated Triage Tool, sheets "age 12 and over" and "under 12 years", files of December 2023, both linked from https://www.who.int/tools/triage. They are signs for a first triage, not limits made for a ward, and the page says so. The sheet for children gives the upper numbers, and the lower numbers for breathing, without a sign; they are read like the adult sheet: critical above the upper and below the lower number. Blood pressure is not offered: the sheets give none as a general vital sign.
- A correction keeps the first value and says who changed it.
- A second person for checking, or for limits the hospital enters itself, is off by default (`workflowRules.observation.verification_second_person`, `workflowRules.observation.policy_second_person`).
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

13 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m06.alertTemplate` | M37 message template | `M06_CRITICAL_OBSERVATION` | on a page |
| `m06.alerts.ownAnswers` | Your own answers to "What was done?" after an alert on a measurement | `[]` | on a page |
| `m06.observationPolicy` | Observation plausibility policy | none (the hospital enters it) | on a page |
| `m06.onDutyRole` | On-duty team (M37 role) | `M06_ON_DUTY_TEAM` | on a page |
| `m06.reminderMinutes` | Minutes before an open alert is sent again | `15` | on a page |
| `m06.retryMaxSeconds` | Longest wait between delivery attempts, in seconds | `120` | on a page |
| `observation.device_readings_must_be_verified` | Device readings must be verified | off | on a page |
| `observation.device_verification.second_person` | A change of the device-reading rule needs a second person | off | on a page |
| `workflowRules.observation.alert_second_person` | Another person must acknowledge a critical measurement | off | on a page |
| `workflowRules.observation.held_second_person` | Another person decides about a measurement that was held back | on | on a page |
| `workflowRules.observation.policy_second_person` | Another person must approve a critical limit | off | on a page |
| `workflowRules.observation.standard_limit_second_person` | Another person must approve a standard critical limit for a vital sign | on | on a page |
| `workflowRules.observation.verification_second_person` | Another person must verify a measurement | off | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 2 files, 29 operations.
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

- The medical director must put critical limits in force, their own or the published ones offered. Until then no measurement raises an alert.
- A device reading can be held until it is verified (`observation.device_readings_must_be_verified`, off). The service supports this, but the bedside and device screens do not send the device yet (`BLK-M06-DEVICE-HOLD-AT-CAPTURE` in `registers/blockers.json`).
- No real monitor has been connected.

## Done when

- [ ] A triage nurse records blood pressure, pulse, temperature, breathing, oxygen and weight, and the doctor sees them in the consultation.
- [ ] The medical director has put the critical limits in force.
- [ ] A value beyond a limit raises an alert, the right person is told, and the alert stays until it is acknowledged.
- [ ] An impossible value, such as a temperature of 370, does not reach the record unnoticed.
- [ ] A wrong value is corrected; the first value, the reason and the name stay readable.
- [ ] The vital signs chart prints from the ward record with the patient's name and the times.
- [ ] A cashier who opens the address is refused.
- [ ] A nurse records a full set in French on a phone.

## Codes and contracts

| Item | Values |
|---|---|
| Module ID | M06 |
| File stem | observations-and-vitals |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m040506-restricted-v1.json`, `medicuria-m06-observation-governance-v1.json` |
| Screens | M06-S01, M06-S02, M06-S03, M06-S04, M06-S05 |

- 2 January 2027 (written, not checked): several measurements of one visit can be read together (`observation-lists`, up to 24 codes, one read record). The consultation page uses it; the other pages still ask code by code.
- 28 December 2026 (written, not checked): the observation lists use the one list look (`table.list-rows`).
