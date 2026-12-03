# M05 clinical notes, diagnoses and encounter documentation - MEGA-600 handoff (Issue #83)

**Source-engineering only.** Not hospital deployment, certification or clinical acceptance. Branch `work/claude-mega-m05-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M05.json` (validated by `tests/test_mega600_registers.py`). **11 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. What already existed (inventory first; nothing rebuilt)
M05 is the note engine inside the shared M04-M06 encrypted case aggregate (`services/clinical-core`, `org.medicuria.longitudinal`):
`NoteActions` (24 operations: draft, sections, diagnoses, problems, references, confidentiality, review, revision, ready-to-sign, sign, co-sign, amendment, entered-in-error), `ClinicalCaseCore` (scope-bound aggregate, hash-chained audit, receipts, outbox), `LongitudinalJdbcPersistence`/`Provisioning`/`EnvelopeCrypto`, V020-V022, the restricted M04-M06 contract (note and note-index reads, shared `commands`), web read route, 7 M05 document templates and the P07 CI (`tools/check_longitudinal.sh`, domain tests only). The persistence had never run on PostgreSQL (V020 grants nothing; tests used a fake). All branches and closed PR heads are in `main`.

## 2. What this PR adds (new vs reused)
**New, additive:** `NoteDocumentationPgIntegrationTest` (6 tests in `src/it/java`); `.github/workflows/m05-documentation-ci.yml`; `registers/mega600/M05.json`; and **byte-identical copies** of three files that the M04 PR also adds so this PR stands alone: `db/runtime-authority/R002__longitudinal_runtime_scope.sql` (runtime allow-policies for the restricted role; an overlay outside `db/migration` because the repository audit forbids GRANT/CREATE POLICY there - flagged for the integration lead), `services/clinical-core/pom.xml` + `.gitignore`, and `tests/test_mega600_registers.py`. Identical additions merge cleanly whichever PR lands first.
**Reused unchanged:** all longitudinal Java, V001-V022, contract, web routes, templates.

## 3. Verification evidence
* Local: PostgreSQL 18.6 container, Java 25, V001-V022 + R002: `mvn test` in `services/clinical-core`: **6 tests, 0 failures**.
* The tests drive the real adapter and `NoteActions`: the full review loop (empty draft refused, only the author edits, no self-review, no edits during review, reviewer comment and revision, resume, ready-to-sign by the reviewer only, signing by the author with the sign capability); signed notes reject edits and an amendment is a separate child note that leaves the original text identical (parent AMENDED); co-signature rules; entered-in-error needs its capability, keeps the content and blocks further amendment; no note before the encounter is active and none after discharge, while the signed record stays; note text never appears in the case row, event rows or digests; a cross-patient write is refused.

## 4. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| verified_new | 11 | 01, 02, 03, 05, 07, 08, 12, 15, 16, 20, 28 |
| partial | 15 | 04, 06, 09, 10, 11, 13, 17, 21, 22, 23, 24, 25, 26, 29, 30 |
| gap_confirmed | 2 | 14, 19 |
| unverified | 2 | 18, 27 |

(The validator enforces that these counts match `registers/mega600/M05.json`.)

## 5. Confirmed gaps and dependencies (not implemented on purpose)
1. **Diagnosis provenance, uncertainty and differential states** (14): codes are plain clinician-entered strings; a structured model needs clinical review.
2. **Attachments, malware gate and consent** (19): no attachment store exists; needs storage and scanning decisions.
3. Consent and redaction of confidential notes (10, 21), note types (11), professional-authority registry (13), validated observation references (17).
4. P03 verified-session and roster wiring for the evidence producer (6); HTTP-boundary tests, handler-to-contract parity, S04-S05 screens, template/XSS review and browser checks (18, 22-27).

No hospital release, certification or clinical acceptance is implied.

## Signing privilege withdrawn during a signature (3 December 2026)
Finding: confirmed. The gateway asked the registry in one transaction and wrote the revision in another. On the earlier code, a revocation committed between the two still produced a signature; cosignatures and amendment signatures used the same path (`aRevocationCommittedBetweenTheRegistryCheckAndTheRevisionRefusesEverySignature` failed).

The first check stays, so an unauthorized caller is refused before the case is locked. The same question is now asked again inside the transaction that writes the revision, for `note.sign`, `note.cosign` and `note.sign_amendment`.

Lock order: the case row first (`FOR UPDATE`), then one current grant row (`FOR SHARE`), both held to commit. A revocation locks only the grant row, so the two cannot deadlock.

* Revocation committed first: the signature is refused, or another current grant is used.
* Revocation in progress: the signature waits (lock timeout 3 s, then refusal) and is refused once the revocation commits.
* Signature first: the revocation waits for the signature to commit. `revoked_at` is stamped after the lock, so it is never earlier than that signature (application and database clocks must be synchronized, as for any audit trail).

This is pessimistic two-phase locking, the standard way to keep an authorization decision valid until the write it authorizes commits (OWASP ASVS: check authorization where the action is performed; CWE-367). A replay of an already committed command writes nothing. No migration was needed: the runtime role already holds the column privileges that `FOR SHARE` requires.

Tests run locally on PostgreSQL 18.6 and Java 25: `NoteSigningAuthorityPgIntegrationTest`, including the three bracketed cases. The signed original keeps its text, signer, diagnosis code and attachment reference after the amendment is signed. The diagnosis and attachment services and the browser were not exercised by this change.

## Practitioner registry and verified privileges (3 December 2026)
V177 and R177 add practitioners and their credentials. A person other than the practitioner and the one who entered the data verifies a credential. The runtime role cannot grant a privilege without a verified credential, or for longer than the credential lasts. Revoking a credential closes its privileges in the same transaction. Basis: primary source verification and four eyes.

`POST /api/v1/clinical/signing-attestation` states the current privileges of the caller in an Ed25519 token of at most 60 seconds, for the signature service of M31 and M14. It refuses when the application and database clocks differ.

The registry is on M33-S04. Practitioners, credential types and privilege codes are facility data entered there. None is in code. Privileges written before V177 keep working until they end or are revoked.
