# Hazard log skeleton (ISO 14971 style) - NOT a risk management file

Source hazards: `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md` section 22.3 (controls, evidence and residual limitations are referenced, not amended). Validation recipes: section 28 (R01-R18). Severity, probability and risk acceptability are **intentionally blank**: they must be assigned by qualified clinical-safety and risk-management staff. Nothing below states that a hazard is controlled.

## Detailed skeleton (H03, H04, H05)

| Field | H03 Duplicate dose / dispense / payment | H04 Incorrect unit / dose / rule | H05 Missed critical result |
|---|---|---|---|
| Control (architecture) | M09/M13/M19 stable business IDs and idempotency | M30 versioned content, unit validation, pharmacist approval | M11/M37 acknowledgement owner and escalation |
| Verification recipes | R03 atomic rollback, R06 delivery disorder (duplicate x10, reorder, restart); crash-position and response-loss tests | R18 standards/contracts (pinned packages, valid and invalid schemas, units); golden cases, boundary tests, rule rollback | R14 critical result (disable SMS, remove first recipient, cross shift boundary); delivery-failure, shift-change and non-response drills |
| Repo artefacts that exist | Generic idempotency and transactional outbox/inbox in clinical-core (V002, V026), operations-core command uniqueness (V003), `docs/program/mega600/M09_*` and `M13_*` dossiers. No dispensing / dosing / payment behaviour is implemented (gated) | `services/clinical-content-core`, `contracts/openapi/medicuria-m30-content-v1.yaml`; M22 medication boundary guard (operations-core V027) | M37 notification delivery reliability (operations-core V014-V016, `NotificationDeliveryService`, `NotificationRetryPolicy`); M11 is gated (`docs/program/mega600/M11_*`) |
| Not implemented / missing | Dispense, dose and payment execution (M09/M13/M19) pending Issue #71 authorisation; crash-position tests for those flows | Clinical rule content and thresholds need independent clinical validation; no dose-checking engine is claimed | Result acknowledgement (M11) pending authorisation; staffed escalation roster is an operational fact |
| Verification status | read from `registers/mega600/medication-administration.json`, `pharmacy-dispensing.json` and `registers/acceptance/modules/medication-administration.json` via TRACEABILITY_MATRIX | read from `registers/acceptance/modules/terminology-and-clinical-content.json` (outside the 20-module matrix) and M22 rows | read from `registers/mega600/laboratory.json`, `registers/acceptance/modules/laboratory.json` and M37 |
| Residual limitation (architecture) | Physical action without confirmation requires review | Clinical content must be independently validated | Escalation recipients must remain staffed |
| Hazardous situation / harm | _to be written by clinical safety officer_ | _to be written_ | _to be written_ |
| Severity / probability / risk / acceptability | _unassigned_ | _unassigned_ | _unassigned_ |
| Owner / review date | _unassigned_ | _unassigned_ | _unassigned_ |

## Index of the remaining architecture hazards (to be expanded the same way)

H01 Wrong patient/action (M01/M36); H02 Stale allergy/order (M07/M08); H06 Conflicting offline records (M38); H07 Unauthorized disclosure (M32/M33); H08 Loss/corruption after recovery (M40); H09 Alert overload or hidden pending action; H10 Post-restore repeated external action (M35/M40).

## Process notes

- Attach a requirement id from `registers/acceptance/modules/*.json` to each control so `tools/certification/traceability.py` can later emit hazard -> requirement -> test rows (not implemented yet).
- Any severity or probability value must be signed by a named human; it must not be inferred from the code.
