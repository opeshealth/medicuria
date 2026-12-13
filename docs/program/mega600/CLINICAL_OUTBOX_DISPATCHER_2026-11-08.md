# Clinical outbox dispatcher and inbox consumer (M01 / M04 / M05 / M06 event semantics)

Branch `work/claude-outbox-dispatcher-2026-11-08`, stacked on the M05 diagnosis-adapter PR. Engineering evidence only; no hospital acceptance is implied. Not self-merged.

## Implemented
* `V026`: lease owner/until, monotonically increasing fence, next attempt, error class and dead-letter marker on `clinical_outbox`; a trigger keeps event content immutable, makes delivered/dead-lettered final and lets fence/attempts only move forward.
* `R006`: a dedicated non-owner `medicuria_outbox_dispatcher` role (cross-tenant by necessity, minimal privilege: reads events, updates dispatch-state columns only) and facility-scoped inbox policies for the runtime role.
* `ClinicalOutboxDispatcher`: `FOR UPDATE SKIP LOCKED` claims with leases and fences, fenced acknowledgement, exponential backoff, bounded attempts then dead-letter, `Sink` seam for the transport.
* `ClinicalInboxConsumer`: processed marker and handler effects in one transaction (exactly-once effect over at-least-once delivery).

## Tests actually run (local, PostgreSQL 18.6, Java 25, non-owner roles)
`OutboxDispatcherPgIntegrationTest` 8/8 (exclusive fenced claims; stale-fence ack refused; 6 concurrent workers deliver 80 events exactly once; backoff and dead-letter; retry success; privilege and immutability; inbox once/duplicate/rollback/concurrency/isolation); whole clinical-core suite 79/79; registers 11/11; migration audit passes.

## Not done
* No broker adapter (the `Sink` interface is the seam; transport choice is the integration lead's), no event-specific consumers, no dispatcher process/scheduler wiring, no dead-letter replay tool or alerting.
* M02 and M16 keep their own outbox tables (different services); the same pattern applies but is not implemented there.
* The four CI workflows now provision the dispatcher role; deployment provisioning of the role is external.
