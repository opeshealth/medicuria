# M08 one-use medication release ticket: interface contract for M13 (and W7/W8)

**[GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]** Contract version `1`. Published ahead of the M08 implementation so the M13 pharmacy-core worker and other consumers can build against a fixed definition. It is an engineering interface. It is not clinical approval, and it supplies no clinical value: every expiry, rule and threshold below is governed configuration that ships empty and refuses.

Authority: architecture v2.1 section 22.2 (pharmacy release/cancellation), section 22.1 (safety revision), tests R01/R02, hazards H02/H03. Safety read side: `docs/program/mega600/M07_SAFETY_STATE_CONTRACT_AND_TEST_PLAN_2026-11-08.md`, implemented by `org.medicuria.safety.PatientSafetyState`.

## 1. Who owns what
| Owner | Owns | Must not |
|---|---|---|
| M08 (clinical-core) | clinical eligibility, tickets, the release decision, stop instructions | hold stock, record a physical movement |
| M13 (pharmacy-core) | `dispense_id`, reservation, stock movement, physical handover | decide eligibility, read or write `patient_safety_state`, keep a private safety store, infer success after a lost response |

M13 never takes the safety lock itself. Architecture section 22.2 steps 3 and 4 run inside clinical-core, which calls `PatientSafetyState.lockAndRead` on M13's behalf. This narrows the row in section 6.5 of the M07 contract, which listed M13 as reading the snapshot: pharmacy-core is a separate service with its own database and cannot hold a row lock in clinical-core.

## 2. Transport and identity
* HTTP on the clinical-core origin, base path `/api/v1/medication`. JSON, closed bodies (an unknown field is 400), `Content-Type: application/json`.
* Scope (tenant, facility, actor, capabilities) comes only from the verified bearer. Scope headers and scope fields are refused.
* While M08 is not authorized, every route answers `503 {"status":503,"code":"module_not_authorized"}`, before authentication. M13 must treat this as "no release".
* `commandId` is a caller-generated UUID. The same id with the same body replays the original result. The same id with a different body is `409 command_id_reused`. M13 derives it deterministically from the dispense id and the operation (issue, consume, handover confirmation, stop resolution, reservation release), so a retry after a lost response is a replay and never a new command.

| Capability | Route |
|---|---|
| `medication:release:request` | issue, reservation release |
| `medication:release:consume` | consume |
| `medication:release:confirm` | handover confirmation, stop resolution |
| `medication:release:read` | query by dispense |

Each route also needs the patient in the care list of the session, or `medication:facility`. Outside both, the answer is `404 not_found` and nothing is written. Pharmacy and release staff work without a care list, so grant them `medication:facility` with the release capabilities. An actor can always replay its own committed `commandId`.

## 3. Shared value shapes
```
Quantity = { "value": "<decimal string>", "unitSystem": "<terminology system>", "unitCode": "<code>" }
```
Quantities are exact. There is no rounding and no unit conversion: a unit that differs from the order's dispense unit is refused. `value` matches `^[0-9]{1,12}(\.[0-9]{1,6})?$` and must be greater than zero. `reservationDigest` is 64 lower-case hex characters (SHA-256 of M13's own canonical reservation record; M08 stores and compares it and never interprets it).

## 4. Operations

### 4.1 Issue (22.2 step 3)
`POST /orders/{orderId}/release-tickets`, capability `medication:release:request`
```
{ "commandId": uuid, "dispenseId": uuid, "orderVersion": int, "patientId": uuid, "reservationDigest": hex64, "proposedQuantity": Quantity }
```
`201` (or `200` with `"replay": true`):
```
{ "ticketId": uuid, "dispenseId": uuid, "orderId": uuid, "orderVersion": int, "patientId": uuid, "safetyRevision": long,
  "rulePackageVersion": int, "rulePackageHash": hex64, "reservationDigest": hex64, "quantity": Quantity, "issuedAt": instant, "expiresAt": instant, "status": "ISSUED", "replay": bool }
```
Inside one transaction clinical-core locks the safety row, then the order, reads a complete snapshot, and checks eligibility. No external call happens in this transaction. One ticket exists per `dispenseId`, for ever. After an expiry or a denial M13 uses a new `dispenseId` with a new reservation.

Quantity accounting is per order: consumed tickets plus live unexpired tickets plus this request must not exceed the order's dispense quantity. Expired tickets and denied tickets release their share.

Drug interaction review (added 2026-12-08, additive): before a ticket is issued, the order version as it is now is screened against the patient's other AUTHORIZED or HELD orders using only the hospital's ACTIVE `M08_INTERACTION_CONTENT` (maker/checker governed; ships empty). A CLEAR screening needs nothing more. Otherwise the pharmacy must have recorded a review of this exact order version, against the same content version and the same findings, through `POST /orders/{orderId}/interaction-reviews` (capability `medication:release:request`; body `commandId`, `ifVersion`, optional `acknowledgement` = `SCREENING_NOT_CONFIGURED` when no list is approved, optional `overrideReasonCode` from the list's approved reasons). Without it issue refuses `409 interaction_review_required`. A finding whose action is BLOCK refuses `409 interaction_contraindicated` and can never be released. `GET /orders/{orderId}/interaction-screen` (capability `medication:read`) shows the current screening and the latest pharmacy review. M13 passes both codes through unchanged.

### 4.2 Consume (22.2 step 4, the serialization point)
`POST /release-tickets/{ticketId}/consume`, capability `medication:release:consume`
```
{ "commandId": uuid, "dispenseId": uuid, "orderVersion": int, "reservationDigest": hex64 }
```
`200` for both outcomes, because a denial is a durable decision and not an error:
```
{ "decisionId": uuid, "ticketId": uuid, "dispenseId": uuid, "decision": "AUTHORIZED_FOR_HANDOVER" | "DENIED", "denialCode": string|null,
  "safetyRevision": long, "decidedAt": instant, "replay": bool }
```
Denial codes: `ticket_expired`, `order_version_changed`, `order_not_active`, `safety_revision_changed`, `safety_inputs_incomplete`, `rule_package_changed`. `reservation_released` is written only by 4.6.

M13 must commit the returned decision and its local state before allowing the physical action. Only `AUTHORIZED_FOR_HANDOVER` permits it.

Refusals that do not use up the ticket: `409 ticket_binding_mismatch` (dispense id, order version or digest does not match the ticket), `404 not_found`, `503` family.

A ticket decides once. Consuming a decided ticket with a different `commandId` is `409 ticket_already_decided`, and no new decision is written.

### 4.3 Query after a lost response (22.2 step 5)
`GET /release-decisions/by-dispense/{dispenseId}`, capability `medication:release:read`
```
{ "ticket": {...as 4.1...}, "decision": {...as 4.2, carrying decisionId, ticketId and dispenseId, without replay...}|null, "handover": {...}|null, "stop": {...}|null }
```
`404 not_found` means no ticket exists for that id. A `503` means unknown, never "no". M13 must not issue another ticket to get past uncertainty.

### 4.4 Handover confirmation (22.2 step 6)
`POST /release-tickets/{ticketId}/handover-confirmation`, capability `medication:release:confirm`
```
{ "commandId": uuid, "dispenseId": uuid, "handedOverBy": uuid, "occurredAt": instant, "dispensedQuantity": Quantity }
```
Idempotent. Requires an `AUTHORIZED_FOR_HANDOVER` decision (`409 no_authorized_decision`). The quantity must not exceed the ticket's quantity (`422 quantity_exceeds_ticket`) and must use its unit (`422 unit_mismatch`). A crash between physical handover and this call is resolved by human reconciliation, never by repeating the dispense.

### 4.5 Stop resolution
`POST /release-tickets/{ticketId}/stop-resolution`, capability `medication:release:confirm`
```
{ "commandId": uuid, "dispenseId": uuid, "outcome": "HANDOVER_DID_NOT_OCCUR" | "HANDOVER_OCCURRED" | "GIVEN_IN_ERROR", "resolvedBy": uuid }
```
Closes the handover-may-have-occurred state for a ticket that has a stop. Set once. `409 no_open_stop` otherwise.

Two endings need no stop (22 December 2026). `HANDOVER_DID_NOT_OCCUR` for an authorised ticket without a handover: the patient never collected the medicine. `GIVEN_IN_ERROR` for a ticket with a confirmed handover: the medicine reached the wrong person; the handover record stays. M08 writes the settled row itself (reason `NOT_HANDED_OVER` or `GIVEN_IN_ERROR`), and in both cases the quantity can be released again.

### 4.6 Reservation release (25 December 2026, additive)
`POST /release-tickets/{ticketId}/reservation-release`, capability `medication:release:request`
```
{ "commandId": uuid, "dispenseId": uuid }
```
`200` with the decision as in 4.2. M13 calls it after it has put the reserved stock back, because an undecided ticket counts against the order until it expires. An undecided ticket is decided `DENIED`, `reservation_released`, and its quantity is free at once. A ticket that is already `DENIED` answers with the decision that stands and nothing new is written, so the call is safe to repeat. A ticket that is `AUTHORIZED_FOR_HANDOVER` is refused with `409 ticket_already_decided`: that case is 4.5. This operation never authorises anything, and a later consume of the same ticket is `409 ticket_already_decided`.

When M08 does not answer, the stock stays free in the pharmacy; M13 sends the call again before the next ticket of the same order.

## 5. Ordering rules
| Sequence | Result |
|---|---|
| Hold/cancel/discontinue commits before consume | consume returns `DENIED`, `order_not_active` or `order_version_changed` |
| Hold/cancel/discontinue commits after `AUTHORIZED_FOR_HANDOVER` | a stop row and `medication.release.stop_requested`; the UI shows handover-may-have-occurred until 4.5 |
| New safety fact after issue, before consume | consume returns `DENIED`, `safety_revision_changed` |
| New safety fact after consume | the order enters the reassessment queue; a stop row is raised for any consumed ticket without a confirmed handover |
| Reservation release (4.6) commits before consume | the ticket is `DENIED`, `reservation_released`; consume answers `ticket_already_decided` |
| Consume commits before reservation release | the first decision stands |
| Expiry | an unconsumed ticket returns `DENIED`, `ticket_expired`; a consumed ticket is never reopened by expiry |

Any write that advances the patient's safety revision invalidates a live ticket, including writes by other modules and by M08 for another order of the same patient. This is deliberately conservative. M13 handles it by requesting a new ticket with a new `dispenseId`.

## 6. Events (clinical outbox, `schema_version` 1)
`aggregate_type` is `medication_release`, `aggregate_id` is the ticket id, and `aggregate_revision` rises by 1 per ticket, so a consumer can detect a gap and quarantine. Identifiers only, no PHI.

| `event_type` | Revision | Payload |
|---|---|---|
| `medication.release.ticket_issued` | 1 | ticketId, dispenseId, orderId, orderVersion, patientId, safetyRevision, expiresAt |
| `medication.release.decision_recorded` | 2 | ticketId, dispenseId, orderId, decision, denialCode, safetyRevision |
| `medication.release.handover_confirmed` | 3 or 4 | ticketId, dispenseId, orderId |
| `medication.release.stop_requested` | 3 or 4 | ticketId, dispenseId, orderId, reasonCode |

M13 consumes these through an inbox with dedup atomic with local effects. `stop_requested` must reach the handover station workflow.

## 7. Refusal codes for issue and consume
| HTTP | Codes |
|---|---|
| 400 | `invalid_request` |
| 401 | `authentication_required` |
| 403 | `permission_denied`, `forbidden` |
| 404 | `not_found` |
| 409 | `command_id_reused`, `patient_merged`, `dispense_already_ticketed`, `order_not_active`, `order_version_changed`, `order_review_required`, `safety_inputs_incomplete`, `release_quantity_exceeded`, `ticket_binding_mismatch`, `ticket_already_decided`, `no_authorized_decision`, `no_open_stop`, `interaction_review_required`, `interaction_contraindicated` |
| 422 | `invalid_quantity`, `unit_mismatch`, `quantity_exceeds_ticket` |
| 503 | `module_not_authorized`, `release_policy_unconfigured`, `rule_package_unconfigured`, `safety_registry_unconfigured`, `lock_timeout`, `serialization_conflict`, `unavailable` |

Any code not listed must be treated as "no release".

## 8. Governed configuration (ships empty)
| Item | Owner | Empty behaviour |
|---|---|---|
| Ticket lifetime (`M08_RELEASE_POLICY.ticketTtlSeconds`). The 60 seconds in architecture 22.2 is a proposal for clinical review and is not shipped | clinical safety lead | `503 release_policy_unconfigured` |
| Rule package | prescribing lead | `503 rule_package_unconfigured` |
| Safety input registry | safety platform content owner | `503 safety_registry_unconfigured` |
| Drug interaction list (`M08_INTERACTION_CONTENT`) | prescribing lead and pharmacy lead | Screening is NOT_CONFIGURED: nothing is checked, the prescriber and the pharmacist must acknowledge that, and issue needs the pharmacy's acknowledged review (`409 interaction_review_required`) |

The unconfirmed-consumption exception and its escalation (architecture 22.2, proposed 60 seconds and 5 minutes) are M13 operational behaviour on configuration M13 owns; they are not in this contract.

## 9. Change control
A breaking change creates version 2 of this file. Additive response fields are not breaking, so consumers must ignore fields they do not know. Request bodies stay closed.
