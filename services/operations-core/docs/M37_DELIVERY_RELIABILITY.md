# M37 delivery reliability (Issue #128) — engineering evidence

Branch `work/claude2-m37-production-delivery-2026-11-08`, based on `main` @ `7bf4eea` (after PR #125).
Engineering evidence only. Not hospital acceptance, not clinical acceptance, not certification.

## What was added (additive; existing leasing/due-queue/schema untouched)
| File | Purpose |
|---|---|
| `db/migration/V014__m37_delivery_reliability.sql` | `SENT`/`DEAD_LETTERED` states, retry/privacy/locale columns on `notification_jobs`; new FORCE-RLS tables `notification_attempts`, `notification_receipts` (append-only), `notification_preferences`, `notification_templates` |
| `NotificationDispatcher` | typed outbound seam; `FailClosed` default never reports success |
| `HttpsNotificationDispatcher` | generic HTTPS JSON adapter, enabled only with URL + host allowlist + bearer |
| `NotificationDeliveryService` | fenced completion, classified retry, dead letter, signed-receipt application, human ack, escalation sweep, unconfirmed-send sweep, consent/template governance, keyset reads |
| `ProviderSignature` | HMAC-SHA256 over provider+cell+facility+timestamp+raw body, key-id rotation, skew window |
| `NotificationTemplates`, `NotificationRetryPolicy`, `NotificationRateLimiter` | injection-safe EN/FR rendering, backoff+jitter, bounded rate limiter |
| `NotificationDeliveryApi`, `NotificationConfig`, `ProviderSignatures` | new endpoints + wiring |

Shared-file edits (owner-collision notice for the integration lead):
* `OperationsSecurity.java`: one `requestMatchers(".../provider-callbacks/M37/*/*/*").permitAll()` line. The callback is HMAC-authenticated in `NotificationDeliveryApi`, not by JWT.
* `.github/workflows/five-operational-integrations-ci.yml`: FORCE-RLS table count 35 -> 39 (V014 adds 4 tables) and the label text.
No OpenAPI contract, #70 file, other module, or screen was modified.

## State model
`QUEUED -> (lease) -> SENT` (provider *accepted*) `-> DELIVERED` (external channels: only via verified signed receipt; internal channel: when the message is in the local inbox) `-> ACKNOWLEDGED` (human, `m37:acknowledge`).
Transient failure: `RETRYING` with exponential backoff + jitter; attempts exhausted or permanent/policy refusal: `DEAD_LETTERED` (then raised to humans by the escalation sweep).
Overdue acknowledgement: `ESCALATED`. A late `BOUNCED` after `DELIVERED` is recorded (`applied=false`) and never regresses state. Delivery is never equated with clinical review.

## Test evidence (real runs, this machine)
Command: `mvn -B -ntp verify` in `services/operations-core`, JDK 25.0.5, Spring Boot 4.1.2.
Database: **PostgreSQL 16.2** (the only local server). **Not 18.6.** The CI workflow targets `postgres:18.6` and has **not been run**.

| Suite | Tests | Result |
|---|---|---|
| `NotificationDeliveryPgTest` (new) | 17 | pass |
| `NotificationReliabilityUnitTest` (new) | 9 | pass |
| all pre-existing operations-core suites | 86 | pass |
| **Total** | **112** | 0 failures, 0 errors, 0 skipped |

V001–V014 applied in order; 39 tables report FORCE RLS.

## Checkpoint status (honest)
`V` verified by an executed test; `P` partial; `B` blocked/not done.

| # | Status | Note |
|---|---|---|
| 01 | P | main SHA logged; PRs #34/#36/#47/#56/#73/#123/#124 not individually reviewed |
| 02 | P | operations-core inventoried; web screens/reports not re-inventoried |
| 03 | P | reused lease/due-queue/schema/store; no formal matrix document |
| 04 | V | state machine + terminal invariants tested |
| 05 | V | intent=item, attempt=(item,lease) unique, receipt=(provider,eventId) unique |
| 06 | V | V014 applies on PG16; 18.6 not run |
| 07 | P | FORCE RLS + restricted role proven on PG16; 18.6 not run |
| 08 | P | cell/facility RLS and workforce admission (existing); **P03 purpose checks not implemented** |
| 09 | V | no stealing, expired-lease fencing, 6-thread concurrent lease test (PG16) |
| 10 | V | audit+outbox transactional; receipts table is the dedup inbox; `publishOutbox` at-least-once publisher with a pluggable sink (V015 grants column-level `UPDATE(published_at)`); **no concrete downstream consumer exists yet** |
| 11 | V | `NotificationDispatcher` |
| 12 | P | generic HTTPS adapter + fail-closed default; **no vendor mapping, never exercised against a live provider** |
| 13 | P | https-only, host allowlist, public-IP check at construction, no redirects, size/time caps tested; **DNS rebinding after construction not pinned**; HTTP layer of adapter untested |
| 14 | P | structured logs with trace id and hashed recipient; no metrics/alarms |
| 15 | V | provider, facility and recipient limits shared in PostgreSQL (V151, see "Shared delivery limits") |
| 16 | V | classified retry, backoff, dead letter, hard `deliver_by` deadline (24h default) |
| 17 | V | replay idempotent, conflict/forgery/stale/wrong-tenant rejected, now also through the HTTP controller (MockMvc standalone) |
| 18 | P | HMAC verification + rotation unit-tested; controller verified via standalone MockMvc; **full Spring context and the `permitAll` security rule are not exercised** |
| 19 | V | per-item hash chain (`notification_audit_chain`, V015); tamper test fails verification |
| 20 | P | consent/opt-out/locale/sensitivity enforced before send; no user-facing preference UI |
| 21 | V | SENT/DELIVERED/ACKNOWLEDGED separated and tested |
| 22 | P | escalation sweep + human ack; no auto clinical decision; no on-call roster routing |
| 23 | P | template versioning, maker-checker, EN/FR; heuristic escaping only |
| 24 | P | heuristic PHI refusal, **not a guarantee**; hospital template approval still required |
| 25 | P | keyset pagination API; **UI not changed or verified** |
| 26 | P | IDOR, mixed facility, replay, cancellation-by-expiry, rotation, skew covered; no HTTP-level tests |
| 27 | P | real PostgreSQL (no H2) but **16.2, not 18.6** |
| 28 | P | Java 25 only; Java 27 and Next/TypeScript not run (not affected) |
| 29 | P | CI count updated (40 tables after V015), this document, `m37-checkpoint-evidence.json`; CI run pending |
| 30 | pending | PR opened separately |

## Residual gates
* Real provider contract, credentials, sandbox and signed-webhook proof (none exist; nothing fabricated).
* PostgreSQL 18.6 CI run; Java 27 informational run.
* `items.status` can still be driven by the generic operations API independently of `notification_jobs.state` (pre-existing coupling).
* Callback body is now read with a hard 16 KiB+1 cap and a Content-Length pre-check.
* Hospital acceptance of templates, consent wording, escalation timings and ack windows.

## 2026-12-03: personal staff inbox
`GET /api/v1/operations/connectors/M37/inbox` returns the messages addressed to the signed-in person, newest first. The recipient comes from the verified token (`<actor uuid>` or `staff:<actor uuid>`). No parameter names another person. It needs `m37:inbox` or `m37:acknowledge`. `m37:inbox` is new and opens nothing else: the delivery queue, attempts and receipts still need `m37:deliver`.

A person with `m37:inbox` can acknowledge an own message once it is DELIVERED or ESCALATED. A message of another person answers `not_found`. `m37:acknowledge` keeps its meaning, so an accountable holder can still take an escalated message. The `staff:` address form is now accepted for the person it names.

M37-S01 and M37-S02 show "Messages to you" in English and French above the staff delivery queue. A laboratory message links to M11-S08 or M11-S09, where the care scope applies.

Before use, give each clinician the operations audience at the identity provider and a current workforce grant that holds `m37:inbox`. Without them the answer stays 403.

Limits:
* Without a delivery provider an internal message stays QUEUED. The person reads it but cannot acknowledge it.
* The synthetic Doctor persona is unchanged and still gets 403. `tests/demo_login.test.mjs` allows one audience per persona and the Doctor already holds the clinical one. The synthetic `notificationrecipient` persona holds `m37:acknowledge` and can open its inbox.

Standard used as the default: least privilege (NIST SP 800-53 AC-6). Tests: `NotificationInboxPgTest`, `tests/m37_notifications_web.test.mjs`, `tests/ops_proxy_route_execution.test.mjs`, `tests/test_m37_notification_openapi_parity.py`.

## Read state, acknowledgement note and history (V1278, 2026-12-20)
`POST .../M37/inbox/read {itemIds}` marks messages of the caller's own inbox as read. It never acknowledges: the state, the deadline and the escalation of an urgent or critical message are unchanged. A routine message (the hospital's routine severities) that its recipient has read is no longer escalated when its deadline passes; a read mark made before the latest forward does not count.

`POST .../M37/{itemId}/acknowledge` takes an optional `note`. The note and the time are written once and PostgreSQL refuses a later change. The setting `m37.criticalAcknowledgementNote` decides when a CRITICAL message needs one: FORM (default: a form that offers the field), ALWAYS (every screen) or OFF.

`GET .../M37/{itemId}/history` returns what happened to a message of the caller's inbox, with staff accounts. This service holds no staff names: the web app takes them from the staff directory. The inbox field is `read_at`, not `read`, so a screen that hides Acknowledge on a `read` row keeps offering it.

`GET .../M37/sent` returns `held_reason` for a message to a role that is waiting: `role_not_addressable` (no active role route, known at once), `nobody_on_duty` or `roster_unavailable`. M37-S03 has the forms for role routes (teams and people chosen by name; one person proposes, another activates) and for `m37.criticalAcknowledgementNote` (one `m37:approve` holder, audited).

Not run yet: compile, tests, PostgreSQL, browser.

## Shared delivery limits (V151, 2026-12-03)

**Scope.** Each limit is a one-minute window within one cell and one facility: `provider-per-minute` (120), `tenant-per-minute` (300, the
facility limit) and `recipient-per-minute` (6), all under `medicuria.ops.notify.`. Facilities that share one provider account each have their own
provider count, so set the per-facility values to fit inside the account's contract. Deploy the same values to every instance.

**Counting.** `notification_rate_windows` holds one row per limit key under FORCE RLS. The row lock orders concurrent dispatchers and the database
clock sets the window. All three permits are taken in one transaction, or none. They commit before the send, so a crash can only under-use a
window. The runtime role cannot delete a window, lower its count or move it back.

**Escalations.** A message is an escalation when its severity is anything other than blank, LOW, MEDIUM or ROUTINE. An unrecognised severity is
treated as an escalation. Routine messages stop at 80 percent of each ceiling (`escalation-reserve-percent`, 20, allowed 0 to 50), and
escalations may use the rest. They are leased before routine messages and retried at the next window. They do not exceed the ceiling itself.

**Held messages.** A hold does not use up a delivery attempt. Each hold writes an attempt row. The first hold of a message also writes an audit and an
outbox event in the same transaction (`M37_ESCALATION_RATE_HELD` or `M37_RATE_HELD`). A message still held after `deliver_by` becomes a dead letter,
which the escalation sweep raises to people. The sweep itself uses no delivery capacity.

**Basis.** Fixed-window limiting with criticality-based reserved capacity (Google SRE, "Handling Overload"). The percentages and limits are
operational defaults for the facility to review, not clinical thresholds.

## Provider account quota, allocation and local escalation (V191, V192, 2026-12-03)

**Account quota.** One provider account is normally shared by every facility. `notification_provider_windows` holds one count per provider for the whole
database. Permits are taken only through `take_notification_provider_permit`, in the same transaction as the V151 facility permits. The row lock orders
processes. The runtime role has no privilege on the table. Routine messages stop at 80 percent, only escalations use the last 20 percent.

**Allocation.** `GET` and `PUT /connectors/M37/allocation` read and set the share of one facility, with an optimistic revision and an append-only history row (who, what, when).
The sum of the shares stays inside the account. A facility without a share uses what no facility was promised.

**Facility settings (V193, M37-S03).** `GET` and `PUT /connectors/M37/limits` hold messages per minute for the hospital (default 300) and for one receiver (6), the
share kept for urgent messages (20 percent, 5 to 50) and the routine severities (LOW, MEDIUM, ROUTINE). A severity outside that list is urgent. CRITICAL and
EMERGENCY can never be routine. A change applies to the next message. Each change is a new append-only row that records the person and time. Every change of the
switches and waiting times, the limits or the allocation also writes one `notification_settings_audit` row by trigger in the same transaction (V194). The audit
relay sends it to M34 as source `m37.settings`. The V001 outbox needs an M37 item, so a settings change has no outbox event. The shared account keeps at least the deployment share (20 percent), so one
hospital cannot use the urgent part of the others. The account ceiling itself belongs to the provider contract and stays a deployment value.

**Independent of SMS, email and internet.** The `internal` channel is delivered by a database write and takes no provider permit. Its receiver must be a
staff address. An urgent external message that is held, refused, failed, or still without a receipt at the sweep is also raised in the local inbox
(`M37_LOCAL_ESCALATION`, one time). Holders of `m37:acknowledge` see it. The transport state does not change, so a local raise is never shown as a
delivery. A failure raises at once. A silent provider is found by the escalation sweep, so the sweep must be scheduled:
set `MEDICURIA_OPS_M37_SWEEP_ENABLED=true` (`NotificationSweepWorker`, off by default, every 60 seconds, every facility, several instances allowed).

**Basis.** Token and window quotas with criticality-based reserve (Google SRE, "Handling Overload"); escalation that does not depend on one
transport (ISO 27799 availability, IEC 80001-1 risk management of clinical networks). The numbers are operational defaults for the facility to review.

## A call for help never comes back to the caller
`POST .../M37/compose` takes `raisedBy`: the staff member whose call a service passes on, for example a ward's report to the doctor. That person is left out of the receivers of the role. When the role has nobody else, the jobs of the second call (`escalationJobs`, or management) are told at once. The caller gets a message, once, when nobody received the call, when only the second call did, and when nobody answered in time.

## An unanswered critical alert is called again
Until somebody acknowledges it, the sweep repeats an internal CRITICAL message every `m37.criticalRepeatMinutes` (10 by default, 5 to 60, V1645). It stays one message: `last_called_at` moves, the bell of every reader brings it to the front again, and once it is escalated the present holders of the second-call jobs are told as well. Each repeat is audited (`M37_CALLED_AGAIN`). Management's copy, announcements, and alerts older than one day when V1645 was applied are not repeated. It runs in the sweep, which is on unless `MEDICURIA_OPS_M37_SWEEP_ENABLED=false`.
