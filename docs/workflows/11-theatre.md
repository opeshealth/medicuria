# 11. Theatre

**Who:** surgeon, anaesthetist, theatre nurse, nurse of the receiving ward.

```mermaid
flowchart TD
  A[Book the procedure] --> B{Emergency?}
  B -->|No| C[Payment] --> D
  B -->|Yes| D[Readiness: identity, site, consent, tests]
  D --> E[Safety checks and first count] --> F[Operation and anaesthesia chart]
  F --> G[Final count] --> H[Recovery] --> I[Ward accepts the patient]
  F --> J[Another outcome: intensive care, transfer, abandoned, death]
```

## Steps

1. **Book a procedure**, `/workforce/surgery/surgical-booking`: procedure, side, surgeon, room, time and priority.
2. **Readiness**, `/workforce/surgery/preoperative-readiness`: identity, site, consent, assessment, tests, fasting and sterile set.
3. **Theatre schedule**, `/workforce/surgery/theatre-schedule`: open the case, name the team, do the safety checks and the first count.
4. **Anaesthesia chart**, `/workforce/surgery/anesthesia-assessment-and-record`: readings and medicines given.
5. Record the operation and the final count.
6. **Recovery**, `/workforce/surgery/recovery-and-handover`: observe, score, then hand over to a named person who accepts.
7. **Instrument sets**, `/workforce/surgery/instrument-sets`, and **Steriliser cycles**, `/workforce/surgery/steriliser-cycles`: follow the sterile sets.

## What the system does by itself

- Keeps time free between two cases in a room.
- Shows theatre the caesarean requests of the labour ward.
- Lists emergency consent exceptions that wait for a second person.
- Charges the procedure once.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| The count does not match | Count again and look for the item. The case closes only with a matching count. |
| No consent on file | Record it. In an emergency the surgeon records the exception and goes on; a second person confirms afterwards. |
| The room is taken | An emergency may take the room with a reason. The planned case gets a new time. |
| Recovery score too low | Keep observing, then score again. |
| The patient does not go back to a ward | Close the case with how it ended: intensive care, other hospital, abandoned or death. A doctor also confirms a death in the patient's record. |

## Settings

| Setting | Default |
| --- | --- |
| `procedures_wait_for_payment` | 1 (yes) |
| `theatre_readiness_check` | 1 (yes) |
| `m14_consent_valid_days` | 30 |
| `theatre_turnover_minutes` | 30 |
| `theatre_recovery_score_to_leave` | 9 |
| `theatre_exception_before_confirmation` | 1 (yes) |
| `theatre_consent_exception_confirm_hours` | 24 |
| `theatre_emergency_may_displace` | 1 (yes) |
| `theatre_operating_doctor_runs_case`: the doctor named as surgeon schedules, starts and cancels their own operation | 1 (yes) |
| `theatre_team_before_entry`, `theatre_first_count_before_incision`, `theatre_medicine_allergy_tick` | 1 (yes) |

## Not built

- Live readings from the anaesthesia machine.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/M14Service.java`, `services/operations-core/src/main/java/org/medicuria/operations/M14CssdService.java`, `apps/web/components/surgery-and-theatre`.
