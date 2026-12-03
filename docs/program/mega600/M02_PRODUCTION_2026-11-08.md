# M02 production completion - availability projection and set-once appointment links

Branch `work/claude-m02-prod-2026-11-08`, **stacked on the M02 wave-2 PR** (cursor paging, admission tests). Engineering evidence only; no clinical or institutional acceptance is implied. Not self-merged.

## Already implemented
Resources, slots with a database exclusion constraint, appointments with a guarded lifecycle (REQUESTED, CONFIRMED, ARRIVED, FULFILLED, CANCELLED, NO_SHOW), reschedule, waitlist offer/accept, external patient proofs, idempotency, audit/outbox, FORCE RLS; 18 tests incl. 12-way booking concurrency.

## Implemented in this delivery
* `GET /api/v1/scheduling/resources/{id}/availability`: bounded (31-day window, limit 100), only open, future, unbooked slots of an ACTIVE resource.
* `V004__m02_appointment_links.sql` and `POST/GET /api/v1/scheduling/appointments/{id}/links`: set-once, immutable, FORCE-RLS binding to the M04 encounter (only once ARRIVED/FULFILLED) and/or the M16 referral (opaque ids); new closed permission `m02:link`; audit + outbox in the same transaction.
* Contract, contract test ids and the PostgreSQL workflow updated.

## Tests actually run (local, PostgreSQL 18.6, Java 25, restricted NOBYPASSRLS role)
scheduling-core 21/21 (3 new: availability, links, concurrent links + isolation). Registers 11/11.

## Not done / dependencies
* Registration (M01) integration: patients are opaque ids with external proofs; no foreign key or live lookup into the M01 master index (different service and database schema).
* Encounter creation after check-in belongs to M04; the link is the M02 half only. M04/M16 do not read the link yet (documented for the integration lead).
* Recurrence and facility time zone, multi-resource booking, shift/qualification linkage (needs the roster feed), override workflow (needs a clinical-governance decision), reminders (M37), proxy/consent (M18, gated), the quarantined clinical-core scheduling slice, screens.
* Controller-level signed-JWT tests and P03 wiring.

Checkpoints verified for M02: 14 of 30 (was 13). 30/30 is not claimed.

## Local patient proof (2026-12-03, owner decision 19)
* `POST /patient-proofs` accepts a proof signed by M01. It checks key, signature, facility, staff member, purpose permission and times, and stores the proof once. A retry with the same idempotency key returns the first answer.
* V013 binds a local proof to its purpose, its staff member and a 30-minute intake window, for appointments and waitlist entries. Proofs from other issuers keep their earlier rules.
* The runtime role can add a local proof. It cannot revoke, extend or change one.
* The clerk checks the patient and gets the proof on M02-S02, M02-S03 (arrival after expiry) and M02-S04. A proof id can still be typed in.
* Choices, their basis and the limits are in `M01_PRODUCTION_2026-11-08.md`.
