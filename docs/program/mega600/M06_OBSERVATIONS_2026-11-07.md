# M06 observations, vitals and longitudinal measurements - MEGA-600 handoff (Issue #84)

**Source-engineering only.** Not hospital deployment, certification or clinical acceptance. Branch `work/claude-mega-m06-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M06.json` (validated by `tests/test_mega600_registers.py`). **11 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. What already existed (inventory first; nothing rebuilt)
M06 is the observation engine inside the shared M04-M06 encrypted case aggregate (`services/clinical-core`, `org.medicuria.longitudinal`): `ObservationActions` (18 write operations - numeric/text/categorical capture, device/context/source/metadata, verification request, verify/reject, recheck request, correction capture and verification, invalidation, observation sets - plus the read projections `timeline` and `correctionLineage`), `ClinicalCaseCore`, `LongitudinalJdbcPersistence`/`Provisioning`/`EnvelopeCrypto`, V020-V022, the restricted M04-M06 contract (observations and lineage reads, shared `commands`), web read route, 7 M06 templates and the P07 CI (domain tests only). The persistence had never run on PostgreSQL. All branches and closed PR heads are in `main`.

## 2. What this PR adds (new vs reused)
**New, additive:** `ObservationPgIntegrationTest` (8 tests in `src/it/java`); `.github/workflows/m06-observations-ci.yml`; `registers/mega600/M06.json`; and **byte-identical copies** of the three files the M04 PR also adds so this PR stands alone: `db/runtime-authority/R002__longitudinal_runtime_scope.sql` (runtime allow-policies for the restricted role; an overlay outside `db/migration` because the repository audit forbids GRANT/CREATE POLICY there - flagged for the integration lead), `services/clinical-core/pom.xml` + `.gitignore`, and `tests/test_mega600_registers.py`. Identical additions merge cleanly whichever PR lands first.
**Reused unchanged:** all longitudinal Java, V001-V022, contract, web routes, templates. **No production code was changed.**

## 3. Verification evidence
* Local: PostgreSQL 18.6 container, Java 25, V001-V022 + R002: `mvn test` in `services/clinical-core`: **8 tests, 0 failures**.
* The tests drive the real adapter and `ObservationActions`: capture -> verification request -> independent verification (self-verification, missing capability and premature verification refused; no edits while pending); rejection keeps the value and reason; non-finite, malformed, incomplete, extra-field and duplicate captures are refused and leave no revision; corrections keep the original, require the same code and an existing prior, need independent verification, and the lineage is reconstructable in both directions; invalidation needs its capability and a reason and keeps the record; measurement time and recording time are distinct and the timeline is ordered by measurement time, bounded and scope-checked; observation sets complete only when every member is verified; no capture before activation or after closure and values are ciphertext at rest.
* One test documents two confirmed gaps by current behaviour: units are free text (the unit 'banana' is accepted) and no reference-range or critical-result concept exists, so nothing is diagnosed or escalated.

## 4. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 1 | 21 |
| gap_confirmed | 3 | 12, 19, 20 |
| partial | 14 | 04, 06, 09, 10, 13, 15, 16, 22, 23, 24, 25, 26, 29, 30 |
| unverified | 1 | 27 |
| verified_new | 11 | 01, 02, 03, 05, 07, 08, 11, 14, 17, 18, 28 |

## 5. Confirmed gaps and dependencies (not implemented on purpose)
1. **UCUM/terminology and plausibility rules** (12, 19): need the M30 terminology service and clinical review.
2. **Reference ranges, critical-result escalation** (13, 20): clinical governance decisions; escalation would route through M37.
3. **M03 triage and M36 device contracts** (21): M03 is excluded and M36 is gated by Issue #71.
4. Staleness policy and quarantine store (15), typed source model (16), consent and redaction (10), P03/roster wiring (6), charts/printables/screens, HTTP-boundary tests in CI, route/DTO parity test and browser checks (22-27).

No hospital release, certification or clinical acceptance is implied.
