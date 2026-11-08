# M16 production completion - reasons, withdraw, links, escalations (second delivery)

Branch `work/claude-m16-prod-2026-11-08`. Engineering evidence only; no clinical or institutional acceptance is implied. Not self-merged.

## Already implemented before this delivery
Referral store with consent/receiving/handover/follow-up proofs, maker-checker at every step, immutable transition history, audit and outbox in the same transaction, FORCE RLS (V001-V002), 3 + 8 PostgreSQL tests; keyset paging and admission tests are in the separate wave-2 PR.

## Implemented in this delivery
* `V003__m16_links_reasons_withdraw_escalation.sql` (additive): `reason_code` on the immutable history; `WITHDRAWN` state (status check and guard function extended; a deferred trigger forces a reason on withdrawal); set-once `referral_links` (encounter / appointment, opaque ids); `referral_escalations` with independent acknowledgement; FORCE RLS and least-privilege grants.
* `ReferralStore`: `withdraw` action (reason required, only before a decision), optional reason on reject/cancel, `link`, `links`, `escalate`, `acknowledgeEscalation`, `escalations`; new closed permissions `m16:withdraw`, `m16:link`, `m16:escalate`, `m16:escalation_ack`; REST endpoints in `ReferralApi`; contract and contract test updated.
* Existing tests updated where the old behaviour is now intentionally different (migrations loaded from the directory, 8 RLS tables, `withdraw` now exists, the "no reason column" gap is closed).

## Tests actually run (local, PostgreSQL 18.6, Java 25, restricted NOBYPASSRLS role)
referrals-core 19/19: `ReferralLifecycleExtensionsIntegrationTest` 8 (withdraw, DB-level reason requirement, reasons, set-once links incl. concurrency, escalation + independent acknowledgement, cross-facility isolation, idempotency), `ReferralConcurrencyIsolationIntegrationTest` 8, `ReferralPgIntegrationTest` 3. Registers 11/11. The m16 OpenAPI node test shows the known CRLF-only failure locally (identical on unmodified main) and passes with repository line endings in CI.

## Deliberately NOT implemented (needs a decision, not code)
* A governed emergency override that waives maker-checker or consent: the escalation is visible and audited but bypasses nothing. Waiving a safeguard needs a clinical-governance decision.
* Reopen of a rejected/withdrawn referral (re-consent policy), cryptographic signatures, free-text reasons.
* Verification of the encounter / appointment ids against M04 / M02, and consumption of the link by those modules (the other side of the dependency is documented here for the integration lead).
* Outbox dispatcher/inbox, receiving-facility scope, cross-cell transport, patient-safe projection (M18, gated), screens and browser checks.

Checkpoints verified for M16: unchanged by this PR (three gap_confirmed items became partial). 30/30 is not claimed.
