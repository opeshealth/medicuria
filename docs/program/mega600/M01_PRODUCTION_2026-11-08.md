# M01 production completion - identity lifecycle (second delivery)

Branch `work/claude-m01-prod-2026-11-08`, based on `main` 7bf4eea. Engineering evidence only; no hospital release, Health ID/MPI or clinical acceptance is implied. Not self-merged.

## Already implemented before this delivery
Provisional registration transaction (`RegistrationJdbc`), registration policy/authorization/draft, duplicate-review gate, review-path guard classes, DDL V001-V022, runtime overlay R001 and 12 PostgreSQL tests (earlier MEGA-600 PR).

## Implemented in this delivery
* `V023__m01_identity_lifecycle.sql`: superseded-demographics lineage, identity events (audit + command claim), maker-checker merge requests, and a `patient_master_index` transition guard trigger (keys immutable, revision +1, MERGED terminal, no downgrade from VERIFIED, VERIFIED needs a verification event, MERGED needs an approved request).
* `R003__m01_identity_lifecycle_runtime_scope.sql`: scoped policies and column-level grants for the restricted runtime role; lineage/events are append-only.
* `PatientIdentityJdbc`: demographic update and correction (verified names/birth dates change only by correction), identity verification by a different person, merge request/decision (never automatic, stale-basis refusal), duplicate-candidate lookup, scoped read with lineage, keyset page. Idempotent commands, optimistic revisions, outbox in the same transaction.
* `PatientRegistryHttpHandler`: authenticated HTTP adapter (register, page, read, demographics, identity-verification, merge-requests, decision) with strict JSON, closed field sets and no caller-supplied scope.
* `contracts/openapi/medicuria-m01-patient-registry-v1.json` + `tests/test_m01_registry_contract.py` (route/field parity, mutation check).

## Tests actually run (local, PostgreSQL 18.6, Java 25, restricted NOBYPASSRLS runtime role)
Whole clinical-core suite 48/48: `PatientIdentityPgIntegrationTest` 11, `PatientRegistryHttpPgIntegrationTest` 2, existing registration 12 (two assertions updated because R003 intentionally supersedes the R001 "no status update" rule), longitudinal 23. Registers validator 11/11, contract parity 4/4. CI runs are linked on the PR.

## Not done / external dependencies
* Health ID/MPI integration (M01-17, blocked: no specification or sandbox).
* Guardian/proxy model (consent-law decision), mortality reference (M27), unmerge.
* Index population service and review-queue API for duplicate candidates; outbox dispatcher and inbox.
* P03 verified-session and roster wiring of `PatientRegistryHttpHandler` (integration lead; the handler takes `BearerAdmission` and `Posture`).
* Canonical screens M01-S04..S06 are not connected in this PR (UI work follows against these endpoints); EN/FR and browser checks are unverified.
* Replayed registration commands return 503 (existing `RegistrationJdbc` behaviour), not a replay response.

Checkpoints verified: 13 of 30 (was 8). 30/30 is not claimed.

## Command retries (2026-12-02, commit `2e607d41ca324fb099e6f69a134e48aa515532b0`)
Fault found by the #517 audit: a retried merge request answered with a new request id that was never stored. `PatientRegistryHttpHandler` sent the id it had just generated, not the stored one.

* A retry returns the original request id and the original `PENDING` receipt with HTTP 200 and `replay: true`, also after the request was decided. `GET /{id}/lineage` shows the current state.
* A replay must match what was recorded: person, patients, reason and evidence. Otherwise the answer is 409 `command_id_reused`. Demographic changes also compare the stored values, and merge decisions the decided request; both accepted a different request before.
* A transaction advisory lock per command id serialises concurrent retries. One request is created and the others replay it.
* Merge reversal is unchanged. No migration: the event and its request share one transaction and one time, so requests stored before this fix replay correctly too.

Tests, PostgreSQL 18.6, restricted NOBYPASSRLS role, synthetic data. Before the fix: 19 run, 5 failures, 1 error, all six in the new tests. After: the same two classes 19/19. Whole clinical-core suite: 454 run, 0 failures, 8 errors, from the local setup. Seven came from a missing dispatcher password and passed when their classes were rerun with it. `NursingHttpPgIntegrationTest.realPublishedRosterIsScopedAndRecheckedOnEveryHandover` was not run, because it needs the packaged M24 service.

Still open:
* After a rejected merge, a second request for the same source patient is refused with 409 `conflict` until that patient's revision changes, because the outbox accepts one event of a type per revision. Fixed on 2026-12-03, see the next section.
* The web screens create a new command id for every submit, so a person who submits again after a lost response sees 409 `conflict`, not a replay.
* `PatientAttributeService` replays return stored ids and states, but a code proposal does not compare labels, and retire and code-decision replays do not compare the reason.

## Proposing a rejected merge again (2026-12-03, commit `ad9e5d4055f5e8ea8f98b519598dacc515fc663a`)
Fault: after a rejected merge, a new proposal for the same pair was refused with 409 `conflict` until the source patient's revision changed. `clinical_outbox` accepted one event of a type per patient revision (V002), and a rejection does not change the patient. Two proposals for one pair in opposite directions could also be open together, and submitting them at the same time could deadlock.

* A new command after a rejection creates a new request with its own id, audit event and outbox event. A different person must review it. The rejected request is unchanged, and the runtime role can neither change nor delete it.
* `V153__m01_merge_reproposal.sql` makes `patient.merge.requested` and `patient.merge.rejected` unique per command. Every other outbox event keeps the V002 rule.
* V153 allows one open proposal per pair, in either direction. A second one is refused with 409 `conflict` and leaves no audit or outbox row.
* Both records are locked in one fixed order. Audit, request and outbox are still written in one transaction.
* V153 stops and changes nothing while one pair has an open proposal in both directions. A person must reject one of them before the upgrade.
* Rollback SQL is in the V153 header. It is refused, and changes nothing, once a pair has two requests or two rejections at one revision.

Tests, PostgreSQL 18.6, restricted NOBYPASSRLS role, Java 25, synthetic data. Before the fix `PatientIdentityPgIntegrationTest` had 17 run, 2 failures, 1 error, all in the three new tests. After: 13 clinical-core classes that use the registry or the outbox, 123 run, 0 failures, 0 skipped. V153 was also applied, rolled back and applied again, refused with a reversed open pair, and its rollback refused after a pair was proposed again. Not run: the whole clinical-core suite, the web screens and hosted CI.

Still open:
* Merge reversal has the same limit. After a rejected unmerge, a new unmerge request is refused until the patient's revision changes. Fixed on 2026-12-03, see the next section.
* The web screens still create a new command id for every submit.

## Local identity proof and controlled merge reversal (2026-12-03, owner decisions 7 and 19)
Migration V172 with runtime scope R172, M02 V013, screens M01-S02, M01-S06, M02-S02, M02-S03 and M02-S04 in English and French. No external identity service is used. Clinical and data-steward review is still needed.

Identity proof (decision 19). The hospital values are settings of each facility, edited on M01-S06 with the new capability `patient:identity-settings`. They apply to the next proof without a restart. Each change is a new version with author, reason and event.

| Choice | Basis |
|---|---|
| M01 signs a proof (Ed25519); M02 checks it with a public key. No shared database or secret | Services keep separate databases; RFC 8032 |
| A proof is bound to facility, patient, purpose (BOOK, WAITLIST, ARRIVAL), staff member, assurance level and expiry | Purpose limitation and least privilege |
| Setting: present within 10 minutes (2 to 15), then use within 30 minutes (5 to 60) for a new booking or waitlist entry. M02 accepts each proof once | Replay protection; a check belongs to the person present now |
| Setting: validity for later steps is 90 days for VERIFIED (1 to 365) and 7 days for PROVISIONAL (1 to 30). An expired proof can be replaced by a new one, a revoked one cannot | Conservative defaults; the bounds are safety ceilings |
| Evidence: name and birth date, a recorded number, a document, or a guardian | Two identifiers, as in WHO and Joint Commission patient identification guidance |
| Setting: accepted checks and accepted document types with their English and French names. Defaults: all five checks; national identity card, passport, birth certificate, residence permit, refugee card, driving licence | Local documents differ by country |
| Setting: purposes that need a VERIFIED identity. Default: none, so an unidentified patient can be booked | Care is not delayed |
| The service sets the assurance level. VERIFIED needs a registrar and a different verifier | Separation of duties, as in the M01 verification rule |
| A person cannot issue a proof for an unverified identity they registered (`second_person_required`) | Same rule; V013 checks it again |
| Newborn, unidentified and undocumented patients get a recorded reason. They leave the list by verification or a reviewed merge | Care is not delayed; nothing is guessed |

Without a key, M01 answers `proof_issuer_not_configured` and M02 `identity_proof_not_configured`. New capability: `patient:identity-proof`, for registration and scheduling clerks. Production settings: `identityProof` in the chart and `deploy/production/REQUIRED_INPUTS.md`.

Merge reversal (decision 7).

| Choice | Basis |
|---|---|
| Records from before the merge return by their own patient id. A merge never rewrote it | Preserved provenance |
| Records written after the merge, under either patient, go to a worklist. One person proposes the patient with evidence, another confirms | A system cannot know who a later record is about |
| The preview gives a digest of the merge, both revisions and the ambiguous records. It is needed for the proposal and again, fresh, for the approval | The approver sees what is approved; version lock |
| The requester cannot approve. A surviving record that was merged again must be restored first | Separation of duties; reverse in order |
| Signed records are not moved, changed or deleted. The attribution is stored beside them and published as an event | Record integrity |
| A rejected reversal can be proposed again. V172 makes those outbox events unique per command, as V153 did for merges | The fault listed in the previous section |

Limits:
* Records in other services are not read. The preview names those services, and a person checks them.
* Guardian relations (`PatientIdentityProofService.java`) and provisional reasons are closed lists, not settings.
* The attribution does not change the chart view yet. How it is shown needs a clinical governance decision.
* M02 does not revoke a proof when M01 later merges or restores the patient. Expiry limits it.
* The synthetic stack has no identifier store, so the number check answers `identifier_check_unavailable` there. A patient inserted without a registration answers `registrar_unknown`.
* A new clinical table with a patient id must be classified in `PatientMergeReversal`; a test fails otherwise.

Tests: see the notes of 2026-12-03 in `registers/acceptance/modules/M01.json` and `M02.json`.
