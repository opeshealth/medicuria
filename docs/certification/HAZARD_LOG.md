# Hazard log skeleton (ISO 14971 style) - NOT a risk management file

The hazards and their main controls are in [quality and release](../spec/06-quality-and-release.md), section 6. Severity, probability and risk acceptability are **intentionally blank**: they must be assigned by qualified clinical-safety and risk-management staff. Nothing below states that a hazard is controlled.

## Detailed skeleton (H03, H04, H05)

| Field | H03 Duplicate dose / dispense / payment | H04 Incorrect unit / dose / rule | H05 Missed critical result |
|---|---|---|---|
| Control (architecture) | M09/M13/M19 stable business IDs and idempotency | M30 versioned content, unit validation, pharmacist approval | M11/M37 acknowledgement owner and escalation |
| Verification recipes | R03 atomic rollback, R06 delivery disorder (duplicate x10, reorder, restart); crash-position and response-loss tests | R18 standards/contracts (pinned packages, valid and invalid schemas, units); golden cases, boundary tests, rule rollback | R14 critical result (disable SMS, remove first recipient, cross shift boundary); delivery-failure, shift-change and non-response drills |
| Where it is in the program | [Giving medicines](../spec/05-modules/medication-administration.md), [dispensing](../spec/05-modules/pharmacy-dispensing.md), [billing](../spec/05-modules/billing-and-cashier.md) | [Prescribing](../spec/05-modules/medication-prescribing.md), [clinical content](../spec/05-modules/terminology-and-clinical-content.md) | [Laboratory](../spec/05-modules/laboratory.md), [notifications](../spec/05-modules/notifications.md) |
| Still needed | Independent review (Issue #71); a test that cuts the connection at every step | Clinical content and limits approved by the hospital | Critical limits entered by the hospital; people on duty to receive the alert |
| Residual limitation (architecture) | Physical action without confirmation requires review | Clinical content must be independently validated | Escalation recipients must remain staffed |
| Hazardous situation / harm | _to be written by clinical safety officer_ | _to be written_ | _to be written_ |
| Severity / probability / risk / acceptability | _unassigned_ | _unassigned_ | _unassigned_ |
| Owner / review date | _unassigned_ | _unassigned_ | _unassigned_ |

## Index of the remaining architecture hazards (to be expanded the same way)

H01 Wrong patient/action (M01/M36); H02 Stale allergy/order (M07/M08); H06 Conflicting offline records (M38); H07 Unauthorized disclosure (M32/M33); H08 Loss/corruption after recovery (M40); H09 Alert overload or hidden pending action; H10 Post-restore repeated external action (M35/M40).

## Process notes

- Any severity or probability value must be signed by a named human; it must not be inferred from the code.
