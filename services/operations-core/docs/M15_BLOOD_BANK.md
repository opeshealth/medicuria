# M15 Blood bank and transfusion (V090, V091)

Built at the product owner's direction. Source for this module was unknown (Issue #71). Not claimed complete; not approved for clinical use.

## What is implemented
* Lifecycle `RECEIVED -> AVAILABLE | QUARANTINED -> RESERVED -> ISSUED -> ADMINISTERED`, plus `RETURNED -> (independent review) -> AVAILABLE | DISCARDED` and `DISCARDED`. Enforced in `BloodWorkflow` and again by DB triggers (illegal transition, terminal state, issue without reservation, administration without two distinct passed bedside checks).
* API `/api/v1/operations/M15/*` (units, actions, screening, transfusion, trace, policy-status). Permissions `m15:*`. Every command carries `commandId` (idempotent, request-hash bound), `expectedVersion`, writes audit + outbox in the same transaction.
* Independence: screening reviewer differs from intake actor and result recorders; return reviewer differs from returner; custody receiver differs from issuer and is on shift (`m15:custody_receive`); bedside checks need two different staff; reaction reviewer differs from reporter.
* Bedside identity mismatch is a hard stop: recorded, escalated through the outbox (`BEDSIDE_MISMATCH_ESCALATION`), HTTP 409 `bedside_identity_mismatch`. A reaction escalates (`REACTION_ESCALATION`) and blocks completion until independently reviewed.
* Compatibility is re-validated twice in the writing transaction: at `ISSUE` and again at `ADMINISTER`. If the reserved grouping, crossmatch or policy row is revoked or outside its validity, the command is refused (409 `evidence_revoked_or_expired`) and nothing is written. The unit stays `ISSUED`, so it can be returned, reviewed and reserved again on current evidence. A crossmatch renewed after reservation does not replace the reserved one.
* V091 orders a withdrawal or a new laboratory result against a concurrent issue or start with advisory locks, one per patient for laboratory results and one per policy row (the M27 V006 pattern). A withdrawal in progress resolves before the start decides; a later one waits for the start to commit. The runtime role still has SELECT only on authority tables. A start that has already committed is not undone by a later withdrawal.
* `ISSUE` and `ADMINISTER` also refuse when an unrevoked laboratory result contradicts the reservation: a grouping other than the policy's recipient group (409 `patient_grouping_conflict`), or a crossmatch of this patient with this unit that is not the policy's accepted result (409 `crossmatch_incompatible`), even when the policy does not require a crossmatch. A contradiction not older than the evidence relied on still blocks after its validity ends. Only the laboratory resolves it, by revoking the wrong row. A policy that does not require a crossmatch should still name the accepted result if crossmatches are recorded for that product.
* Laboratory feed contract: when replacing a result in one transaction, insert the new row first, then revoke the old one. The reverse order can deadlock with a start; nothing unsafe is written, but one side must retry.
* V443 laboratory results (`/lab-results`): a grouping or a patient/unit crossmatch is typed by staff holding `m15:intake` and counts only after a DIFFERENT person holding `m15:screen_review` verifies it (`/lab-results/{id}/decision`, `VERIFY|REJECT|REVOKE`). Verification writes the `blood_patient_evidence` row (`approved_by` = verifier, issuer `medicuria-m15-lab-two-person`) in the same transaction; `REVOKE` withdraws it with a reason and blocks issue and administration. The result row is permanent and frozen. Nothing is defaulted: group, result, sample reference and validity end are entered by staff.
* V1334 emergency release: a doctor signs with a reason (`emergencyReason` on the request, or `/requests/{id}/emergency-release`) that blood is given before the group and crossmatch are known. `RESERVE` for that request then accepts a unit named by the hospital's own compatibility rule with the recipient code `GROUP_NOT_KNOWN`; no such rule ships, so nothing is released until the blood bank enters it under two people. Unscreened and expired units, a known incompatible group, an unaccepted crossmatch and disagreeing group results stay refused; issue and the two bedside checks do not change. Another person reviews the release afterwards (`/requests/{id}/emergency-review`).
* V1334 one person in the blood bank: the setting `blood_lab_one_person_allowed` (default 0) lets one person record and validate a grouping or crossmatch, with `m15:screen_review`, or with `m15:second_check` while `blood_second_check_by_colleague` is 1. The row is stamped `single_person` and another person confirms it later (`CONFIRM`) or withdraws it (`REVOKE`).
* V443 structured reactions: `REPORT_REACTION` needs `reaction` {category, severity, signs, onsetAt, transfusionStopped, note} (ISBT categories and grades) and `REVIEW_REACTION` needs `review` {imputability, ...}; `GET /open-reactions` is the physician worklist.
* Not covered: results held by another facility or cell, and any alert for a result that arrives after the transfusion has started.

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
