# M19 printables P10/P11/DOC-M19-07, outbox relay and the M20 HTTP ledger adapter (2026-11-08)

**Built at the product owner's direction. Source for this module was unknown (Issue #71). DO NOT MERGE until the independent Issue #71 reviewer has authorized it. Not claimed complete.** Stacks on PR #290 (`work/claude3-m19-build-2026-11-08`); extends `M19_BUILD_AND_LEDGER_INTERFACE_2026-11-08.md`.

Migrations `V124`-`V126` (V127-V129 were later used by the remaining-printables follow-up, see `M19_REMAINING_PRINTABLES_2026-11-08.md`). Service: `services/operations-core`, package `org.medicuria.operations.billing`.

## 1. Printable documents (V124, `BillingPrintService`, `PrintApi`)
| Code | Document | Source | Grant |
|---|---|---|---|
| P10 | Hospital invoice | ISSUED or SETTLED invoice | `m19:print` |
| P11 | Payment receipt | CONFIRMED payment with its receipt | `m19:print` |
| DOC-M19-07 | Account statement (optional period) | account | `m19:print` |

DOC-M19-03, -04, -05, -06, -08, -09 were NOT built in this PR; they are built in the follow-up `M19_REMAINING_PRINTABLES_2026-11-08.md`.

* Template TEXT (issuer legal name, tax identifier, address, series label, footer, legal notice) is maker-checker configuration (`m19:config` creates, a different `m19:config_approve` actor activates, ACTIVE rows are frozen by trigger, one ACTIVE per code and language). It ships EMPTY. With no ACTIVE template generation fails closed: HTTP 422 `print_template_not_configured:<code>:<locale>`. No legal or tax wording exists anywhere in code or migrations; tax is shown only as the code, basis-point rate and amounts already stored on the lines.
* Structural labels (the catalog section/field names) exist in EN and FR. `locale` is mandatory (`en`|`fr`); each language needs its own approved template.
* Each generation is an immutable `m19_print_documents` row: snapshot JSON, escaped HTML, SHA-256 digest, copy number. Copy 2+ prints `DUPLICATE n`. Same `Idempotency-Key` replays the same copy; a new key is a new copy. Every generation is audited. Drafts, cancelled invoices and unconfirmed (e.g. `UNKNOWN_PENDING_LOOKUP`) payments are refused (`invoice_not_printable`, `payment_not_printable`).
* Patient identity is the opaque `patientRef`; names, addresses and ids of persons are not M19's. The statement due amount is arithmetic of the listed invoices only (invoiced - paid - payer allocated): no interest, fees or policy.
* Endpoints (`/api/v1/operations/M19/billing/print`): `GET|POST /templates`, `POST /templates/{id}/approve|retire`, `POST /invoices/{id}`, `POST /receipts/{paymentId}`, `POST /statements`, `GET /documents`, `GET /documents/{id}`. POSTs need `Idempotency-Key`.

## 2. Outbox relay (V125, `RelayService`, `RelayWorker`, `RelayApi`, `EventSink`)
Delivery of `m19_outbox` events to approved consumers, **at least once**.
* Consumers (kind `HTTPS` signed webhook, or `INPROCESS` sink bean named by the consumer id) and the event-type prefixes they take are maker-checker configuration and ship EMPTY: with no ACTIVE matching consumer nothing is sent and the event stays unpublished (so a consumer approved later can still receive it). `HTTPS` endpoints must be `https://` (plain `http://` only for `127.0.0.1`/`localhost`); the HMAC secret is read from the environment variable NAMED in the consumer row, never stored. No secret = nothing is sent.
* One `m19_relay_deliveries` row per (event, consumer). A delivery is LEASED (`lease_expires_at`) and every lease increments a monotonic `fence` (the database refuses a lower one). Only the worker holding the current fence and owner can complete, retry or kill the delivery; a stalled worker's late answer changes nothing (`complete` returns false). The sink is called outside any transaction. `SKIP LOCKED` lets several workers run at once.
* Failure: retryable answers back off exponentially (`base * 2^(attempt-1)`, capped); after `max-attempts`, a permanent sink answer, or an expired lease with no attempts left, the delivery is DEAD and an append-only `m19_relay_dead_letters` row is written. `m19:relay_admin` can requeue (audited, idempotent, history kept). `published_at` is stamped on the outbox row only when every delivery of the event is DELIVERED.
* Worker scope discovery uses owner-rights function `m19_relay_scopes(n)` which returns only (cell, facility) ids (it needs a migration role with `BYPASSRLS`, as the superuser used in CI). All other work runs per scope as the restricted runtime role under FORCE RLS. The worker is OFF unless `medicuria.ops.m19-relay.enabled=true`; tuning: `max-attempts` (8), `lease-seconds` (60), `backoff-base-seconds` (5), `backoff-cap-seconds` (3600), `batch` (25), `poll-millis` (2000). These are operational parameters, not policy values. No more than 500 scopes are discovered per pass.
* **Idempotent consumer contract** (see `EventSink` javadoc): the same event can arrive more than once. Dedupe on `eventId` (HTTP header `Idempotency-Key` = `X-M19-Event-Id`). `X-M19-Fence` grows per lease of one delivery. Order across events is not guaranteed (use `createdAt`/entity state). Acknowledge only after durably accepting. In-process consumers should use `RelayService.consumeOnce(envelope, effect)`: the inbox row `m19_consumer_inbox` and the effect commit in one transaction.
* Webhook request: `POST` JSON `{eventId,eventType,entityType,entityId,createdAt,payload}`, headers `Idempotency-Key`, `X-M19-Event-Id`, `X-M19-Event-Type`, `X-M19-Delivery-Id`, `X-M19-Fence`, `X-M19-Attempt`, `X-M19-Signature: sha256=<hex HMAC-SHA256 of the body>`. 2xx = delivered; 408/425/429/5xx and network errors = retry; other 4xx = permanent. Redirects are not followed.
* Endpoints (`/api/v1/operations/M19/billing/relay`): `GET|POST /consumers`, `POST /consumers/{id}/approve|retire`, `GET /deliveries?state=`, `GET /dead-letters`, `POST /deliveries/{id}/requeue`.

## 3. M20 ledger adapter (V126, `chargesForEncounter`, `settleClaim`, test-sourced `HttpBillingLedgerAdapter`)
M20's own seam (`services/insurance-core` on `work/claude3-m20-build-2026-11-08`) is `org.medicuria.insurance.BillingLedgerPort { chargesForEncounter(cell,facility,encounterRef); postPayerSettlement(cell,facility,claimId,amountMinor,currency,paymentRef,commandId) }`, defaulting to `Unavailable` ("billing_ledger_unavailable"). M19 now serves both calls over HTTP:

| M20 call | M19 endpoint | Grant | Notes |
|---|---|---|---|
| `chargesForEncounter` | `GET /api/v1/operations/M19/billing/ledger/encounters/{encounterRef}/charges` | `m19:read` | POSTED/INVOICED charges of the encounter's accounts. `unitMinor*quantity==totalMinor`; a discount is folded into an exact unit price or the call fails `charge_not_representable` (409). `codeSystem` comes from the charge code's configured `codeSystem` (maker-checker, ships empty): missing = 422 `code_system_not_configured:<code>`. Also `mixed_currency` (409), `encounter_not_found` (404). `snapshotRef` = SHA-256 of charge ids, versions, amounts. `taxMinor` is informational. |
| `postPayerSettlement` | `POST .../ledger/claims/{claimRef}/settlements` body `{amountMinor,currency,paymentRef}`, header `Idempotency-Key`=`commandId` | `m19:payer` | Settles the ONE live ALLOCATED payer share whose `claimRef` equals the M20 claim id (allocated earlier through `POST .../ledger/invoices/{id}/allocations`). Amount and currency must equal the allocation exactly (`settlement_amount_mismatch`: short/over payment is a finance decision M19 does not make); none = 404 `claim_allocation_not_found`; several = 409 `claim_allocation_ambiguous`. Response `postingRef` = the PAYER_SETTLEMENT journal id. Posting and invoice update are one transaction; the invoice becomes SETTLED when `paid + payerSettled = total`. |

Adapter: `services/operations-core/src/test/java/org/medicuria/insurance/HttpBillingLedgerAdapter.java` implements M20's port (the port file and a `Problem` stub next to it are test copies). To wire M20: copy that one file into `services/insurance-core` and register it as the `BillingLedgerPort` bean when `medicuria.insurance.billing-ledger.base-url` is set and a bearer-token supplier from the verified session seam exists (M20 owner's change; this PR does not touch M20). **Fail closed**: no URL, no supplier, blank token, any transport error, 5xx, 401 or 403 => `Problem("billing_ledger_unavailable")`; 4xx business answers => `Problem("billing_ledger_rejected:<m19 code>")`. M19 takes cell, facility and grants only from the verified bearer token (the port's cell/facility arguments are not sent). The adapter mints and stores no credential. The M20 service principal needs a current workforce grant with `m19:read` and `m19:payer`.

Also available to M20 from the earlier PR: invoice reads, allocate/settle/release by allocation id.

## Verification
PostgreSQL 16.2, not 18.6; CI pending. Database `r4_m19`. Exact counts are in the PR.

## Not built / external
Payment provider adapter and sandbox acceptance; DOC-M19-03/04/05/06/08/09; legal and tax template wording and approval of the P10/P11 layouts (facility finance and legal); relay consumer endpoints and secrets (integration owner); short/over-pay and partial payer settlement policy; web screens for printing and relay administration (not built; the module's browser proxy allow-list deliberately still does NOT expose the print, relay or ledger-by-claim routes, so they are service-to-service/API only).
