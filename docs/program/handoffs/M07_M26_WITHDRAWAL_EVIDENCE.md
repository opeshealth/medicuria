# Allergy withdrawal between M07 and M26

The original service-boundary regression reproduced stale nutrition safety state at [main commit 0415168d](https://github.com/Opesware-Technologies/medicuria/commit/0415168d314dcd12eda51e83e5be6a4115933307). M07 and M26 ran on separate, newly created PostgreSQL 18.6 databases under restricted, non-owner roles. The test asserted FORCE RLS and NOBYPASSRLS for both tables. The test uses synthetic patients and an isolated M07 gate.

| Step | Observed on the canonical implementation |
| --- | --- |
| M07 explicitly assesses no known allergies | Its pull projection provides version 1. M26 applies it and acknowledges a replay without applying it twice. |
| M26 approves a diet and plans a meal | The affected meal is recorded as `PLANNED`. |
| M07 records an explicit unknown assessment | The authoritative list advances to version 2. The pull returns `NOT_FEEDABLE` with reason `UNKNOWN` and no transferable event. |
| M26 reads its committed state before its freshness limit | The snapshot still says no known allergies at version 1. The meal remains `PLANNED`. |

The probe exercises the two real service implementations with a test bridge that passes the existing feed payload. It does not verify HTTP authentication, broker transport, a facility deployment, physical preparation or delivery. No patient harm was observed.

## Verify the repair

Use Java 25 and Maven. Put the PostgreSQL **18.6 server binaries** and a compatible `psql` client on PATH and run as an ordinary OS user. The runner creates its own password-protected cluster on loopback, creates two databases, uses the existing clinical migrations and nutrition fixtures, and stops the private server at exit. Run these commands from the repository root.

```sh
mvn -f services/clinical-core/pom.xml -B -ntp test-compile dependency:build-classpath -Dmdep.outputFile=target/allergy-withdrawal.classpath
mvn -f services/nutrition-core/pom.xml -B -ntp test-compile dependency:build-classpath -Dmdep.outputFile=target/allergy-withdrawal.classpath
python tools/verify_m07_m26_withdrawal.py
```

The historical [baseline probe, 413e20db](https://github.com/Opesware-Technologies/medicuria/commit/413e20dbbee367a97290833cc7a0d49048c045d0), returned **2** and printed

```text
GAP: M07 committed UNKNOWN v2 without a transferable event. M26 retains verified no-known v1 and the affected meal remains PLANNED.
```

The current probe requires the two service implementations, two individual databases, FORCE RLS and PostgreSQL 18.6. It compares the persisted recipient projection with the existing authorized GET representation, delivers that body to the consumer through its normal service method and starts a second Java process against the same databases. Supply `--module-suites` to run the M07 clinical safety suite and full M26 suite in the same isolated cluster. The M07 GitHub Actions lane also invokes both JVM phases and fails if either refuses or skips a required result.

## Implemented scope

The user assigned this bounded M07/M26 repair to Codex on 29 November. In the existing clinical transaction, M07 now writes a recipient-scoped projection beside its shared `allergy.list_changed` event. The new table links the outbox event to the tenant, facility, patient and exact list revision. The clinical writer can append within its facility. The shared payload retains its four metadata fields. Clinical V141, V142, R141 and R142 grant no delivery login. The row policies of the delivery tables are in R142, because the migration audit refuses policies inside migrations. The negative fixture verifies that a rejected projection rolls back the clinical revision and shared event.

The version 1.1 feed preserves the original four fields for positively assessed, mapped lists and explicitly assessed no-known status. A recorded unknown assessment produces a monotonic version with `state: UNKNOWN` and an empty code list. The consumer accepts `UNKNOWN` or `WITHDRAWN` as blocking states. Verify the facility's governed code map before relying on mapped positive assessments.

### Every committed list version reaches nutrition

Until 2 December, a list holding a free-text or unmapped allergy produced `NOT_FEEDABLE` and no message, so nutrition kept an earlier "no known allergies" and the meal stayed `PLANNED`. The extended probe reproduced this on PostgreSQL 18.6 before the change.

M07 now sends a versioned message for every committed list version. Only a patient who was never assessed has nothing to send.

| M07 list | Message to M26 | Reason kept in M07 |
| --- | --- | --- |
| No known allergies | no state, empty codes | none |
| Allergies, all included entries mapped | no state, allergen codes | none |
| Assessment unknown | `UNKNOWN`, empty codes | none |
| Free-text or unmapped entry | `WITHDRAWN`, empty codes | `UNMAPPED_ENTRY` |
| No entry left inside the governed policy | `WITHDRAWN`, empty codes | `REASSESSMENT_REQUIRED` |
| More than 64 codes | `WITHDRAWN`, empty codes | `TOO_MANY_ENTRIES` |
| Feed policy or code map absent | `WITHDRAWN`, empty codes | `FEED_UNCONFIGURED` |

A partly mapped list is withdrawn as a whole. Sending only the mapped codes would let the kitchen treat the list as complete. The reason is a fixed code. It is stored with the projection and returned by the M07 read route. It is never sent to M26. No substance, code system or free text leaves M07. Clinical V141 refuses any stored projection that nutrition could not act on.

**Standard.** HL7 FHIR R4 AllergyIntolerance. "No known allergy" is an explicit assertion, and the absence of a usable record is not one. An entry counts only through its `clinicalStatus` and `verificationStatus`. An entry with `code.text` alone is valid, so it must still affect safety. Which statuses, types and substances are included stays governed site configuration.

**Order and replay.** The delivery worker sends the newest list version first and does not send an older one while a later one is still waiting. After an outage, an old "no known allergies" therefore cannot reach the kitchen before a later allergy. M26 acknowledges an exact repeat, refuses an unseen older version and refuses a changed body under a used event identifier.

**Delivery worker faults found by running it.** Every transaction failed, because PostgreSQL does not accept `'8 seconds'` as a timeout value (it accepts `'8s'`). An authentication refusal from M26 has no JSON body and was recorded as an outage. Both are corrected and the signed HTTPS probe now completes.

**Recovery.** Coding the entry with a mapped substance, or a confirmed reconciliation, creates the next version and restores a verified list. A held meal stays held until staff act. Approving a new code map does not change versions already sent. Each affected patient needs a reconciliation or a correction before nutrition sees the new mapping.

M26 V003 preserves existing verified snapshots. Applying a withdrawal writes a durable source-event fingerprint, advances the patient's version, clears verified knowledge, holds affected undelivered meals, moves loaded or in-transit trays to exception and records audit/outbox in the existing transaction. A conflicting reuse, an unseen older version and wrong cell or facility are refused. Previously consumed exact events are acknowledged after restart. An older format event without a stored fingerprint can be reconciled against the current snapshot. If it has already been superseded and the caller supplies a new command key, reconciliation requires investigation. A newer governed assessment restores verified knowledge while an existing held meal still requires its normal workflow.

## Verified on 2 December 2026

Windows 10, Java 25 and a disposable PostgreSQL 18.6 container, with restricted non-owner roles, NOBYPASSRLS and FORCE RLS. Synthetic data only.

| Check | Result |
| --- | --- |
| Extended probe before the fix | `GAP`, exit 2, reason `UNMAPPED_ENTRY`, meal still `PLANNED` |
| Extended probe after the fix: withdrawal, restart, signed HTTPS delivery | 3 phases pass, on the M07 workflow's schema and on every clinical migration and overlay |
| M07 and safety suites | 38 passed |
| M26 suite | 70 passed |
| M08, safety and M07 HTTP and database suites | 68 passed |
| Composition root and M07 suites on every migration | 32 passed |

The probe was run with the commands of the M07 workflow, not with `tools/verify_m07_m26_withdrawal.py`, because PostgreSQL server binaries are not installed on that computer.

## Verified on 3 December 2026

Commit `a9bb7c53`, Windows 10, Java 25 and a disposable PostgreSQL 18.6 container with every clinical migration and overlay and restricted NOBYPASSRLS roles. Synthetic data only. Main was merged afterwards (`3875e556`) as `cdc30fba`, which changes no clinical-core, pharmacy-core or nutrition-core file. On that merge only the wiring (7 passed) and patient reference integrity (4 passed) classes were repeated.

`m07_nutrition_feed_events` now has the `(tenant_id, patient_id)` foreign key to `patient_master_index` that the other M07 tables have (referential integrity, ISO/IEC 9075). A patient merge keeps the source row and its `patient_id`, so stored projections stay valid through merge and unmerge. The M13 job applied only the `V0`/`R0` files, so the real M08 harness had no projection table. The M13, M07 and M08 jobs and the verification tool now apply the full set.

| Check | Result |
| --- | --- |
| Patient reference integrity without the key | 1 of 4 failed, naming the missing key |
| Patient reference integrity with the key | 4 passed |
| M07, safety, M08, M09, merge and unmerge, composition root | 160 run, 159 passed, 1 error. The local harness had not passed the dispatcher password. That class then passed 7 of 7 |
| M13 release authority on the old migration list | 14 of 14 failed |
| M13 suite on the full set | 69 passed, including release authority 14 of 14 |
| M07 to M26 probe, withdrawal, restart and signed HTTPS delivery | 3 phases pass |
| M26 suite | 70 passed |

Hosted CI, Helm rendering and `tools/verify_m07_m26_withdrawal.py` end to end were not run.

## Commissioning and remaining gates

1. Apply nutrition V003 and deploy the new M26 application to every reader and writer. Drain old instances before admitting withdrawals. The old API enforces `spring.jackson.deserialization.fail-on-unknown-properties` in `services/nutrition-core/src/main/resources/application.yml` and refuses the added field. Rollback to an older reader after any persisted withdrawal needs separate migration and clinical review.
2. Apply clinical V141 and V142, then R141 and R142, before deploying the M07 writer. Existing historical outbox events have no recipient projection or newly minted source proof. Reconcile existing deployments through an approved cutover process. This migration preserves their history.
3. Independently commission recipient-specific event reading, current consent/recipient authorization, target credentials, delivery receipts, outage/retry and monitoring. The local test uses privileged fixture observation for source assertions and the restricted service roles for clinical operations. A separate transport workstream owns authenticated automated delivery and its tests.
4. Obtain the hospital's approved terminology, feed policy, privileges, deployment verification and independent clinical/source authorization under [Issue #71](https://github.com/Opesware-Technologies/medicuria/issues/71). The module acceptance statuses remain unverified.
5. The delivery job reads a writer token that may be valid for at most 15 minutes. Nothing in this repository issues or renews it. The hospital's secret store must do so, otherwise delivery stops with `WRITER_UNAVAILABLE`.
6. The synthetic stack does not run the delivery job. Changes only to `events/nutrition/**` or `tests/integration/M07M26Delivery.java` do not start the M07 workflow.
