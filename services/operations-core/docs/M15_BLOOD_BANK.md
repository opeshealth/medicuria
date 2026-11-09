# M15 Blood bank and transfusion (V090)

Built at the product owner's direction. Source for this module was unknown (Issue #71). Not claimed complete; not approved for clinical use.

## What is implemented
* Lifecycle `RECEIVED -> AVAILABLE | QUARANTINED -> RESERVED -> ISSUED -> ADMINISTERED`, plus `RETURNED -> (independent review) -> AVAILABLE | DISCARDED` and `DISCARDED`. Enforced in `BloodWorkflow` and again by DB triggers (illegal transition, terminal state, issue without reservation, administration without two distinct passed bedside checks).
* API `/api/v1/operations/M15/*` (units, actions, screening, transfusion, trace, policy-status). Permissions `m15:*`. Every command carries `commandId` (idempotent, request-hash bound), `expectedVersion`, writes audit + outbox in the same transaction.
* Independence: screening reviewer differs from intake actor and result recorders; return reviewer differs from returner; custody receiver differs from issuer and is on shift (`m15:custody_receive`); bedside checks need two different staff; reaction reviewer differs from reporter.
* Bedside identity mismatch is a hard stop: recorded, escalated through the outbox (`BEDSIDE_MISMATCH_ESCALATION`), HTTP 409 `bedside_identity_mismatch`. A reaction escalates (`REACTION_ESCALATION`) and blocks completion until independently reviewed.

## What ships EMPTY (fail closed; loaded by an independent authority, runtime role is SELECT only)
| Table | Gate |
|---|---|
| `blood_storage_locations` | approving storage for AVAILABLE units (`storage_policy_not_configured`, `storage_not_approved`) |
| `blood_screening_policy` | required tests and accepted results per product (`screening_policy_not_configured`, `screening_incomplete`); a non-accepted result quarantines |
| `blood_compat_policy` | permitted recipient/unit group pairs per product and whether crossmatch is required (`compatibility_policy_not_configured`, `incompatible_unit`) |
| `blood_patient_evidence` | independent laboratory grouping and crossmatch evidence (M11 seam); recipient group is read from here, never from a request |

No group names, tests, thresholds, storage ranges or expiry rules are defined in code. Unit expiry is the data recorded at intake and compared with the clock.

## External dependencies / not done
* Authority loaders for the four tables above (policy owner and laboratory), and the M11 evidence feed.
* Patient identity: `patientRef`/`scannedPatientRef` are opaque UUIDs. Resolving a wristband token to a patient is an M01 contract; nothing is invented here.
* Outbox consumer (escalation delivery to M37/M09/M10), printables binding (HT-BLO specimens stay unapproved), device/scanner integration.
