# Allergy withdrawal between M07 and M26

The original service-boundary regression reproduced stale nutrition safety state at [main commit 0415168d](https://github.com/Opesware-Technologies/synqoria/commit/0415168d314dcd12eda51e83e5be6a4115933307). M07 and M26 ran on separate, newly created PostgreSQL 18.6 databases under restricted, non-owner roles. The test asserted FORCE RLS and NOBYPASSRLS for both tables. The test uses synthetic patients and an isolated M07 gate.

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

The historical [baseline probe, 413e20db](https://github.com/Opesware-Technologies/synqoria/commit/413e20dbbee367a97290833cc7a0d49048c045d0), returned **2** and printed

```text
GAP: M07 committed UNKNOWN v2 without a transferable event. M26 retains verified no-known v1 and the affected meal remains PLANNED.
```

The current probe requires the two service implementations, two individual databases, FORCE RLS and PostgreSQL 18.6. It compares the persisted recipient projection with the existing authorized GET representation, delivers that body to the consumer through its normal service method and starts a second Java process against the same databases. Supply `--module-suites` to run the M07 clinical safety suite and full M26 suite in the same isolated cluster. The M07 GitHub Actions lane also invokes both JVM phases and fails if either refuses or skips a required result.

## Implemented scope

The user assigned this bounded M07/M26 repair to Codex on 29 November. In the existing clinical transaction, M07 now writes a recipient-scoped projection beside its shared `allergy.list_changed` event. The new table links the outbox event to the tenant, facility, patient and exact list revision. The clinical writer can append within its facility. The shared payload retains its four metadata fields. Clinical V141 and R141 grant no delivery login. The negative fixture verifies that a rejected projection rolls back the clinical revision and shared event.

The version 1.1 feed preserves the original four fields for positively assessed, mapped lists and explicitly assessed no-known status. A recorded unknown assessment produces a monotonic version with `state: UNKNOWN` and an empty code list. The consumer accepts `UNKNOWN` or `WITHDRAWN` as blocking states. Verify the facility's governed code map before relying on mapped positive assessments. A non-feedable positive assessment still produces `NOT_FEEDABLE` and its reason. The commissioning team must separately verify the operational handling and escalation of such events.

M26 V003 preserves existing verified snapshots. Applying a withdrawal writes a durable source-event fingerprint, advances the patient's version, clears verified knowledge, holds affected undelivered meals, moves loaded or in-transit trays to exception and records audit/outbox in the existing transaction. A conflicting reuse, an unseen older version and wrong cell or facility are refused. Previously consumed exact events are acknowledged after restart. An older format event without a stored fingerprint can be reconciled against the current snapshot. If it has already been superseded and the caller supplies a new command key, reconciliation requires investigation. A newer governed assessment restores verified knowledge while an existing held meal still requires its normal workflow.

## Commissioning and remaining gates

1. Apply nutrition V003 and deploy the new M26 application to every reader and writer. Drain old instances before admitting withdrawals. The old API enforces `spring.jackson.deserialization.fail-on-unknown-properties` in `services/nutrition-core/src/main/resources/application.yml` and refuses the added field. Rollback to an older reader after any persisted withdrawal needs separate migration and clinical review.
2. Apply clinical V141, then R141, before deploying the M07 writer. Existing historical outbox events have no recipient projection or newly minted source proof. Reconcile existing deployments through an approved cutover process. This migration preserves their history.
3. Independently commission recipient-specific event reading, current consent/recipient authorization, target credentials, delivery receipts, outage/retry and monitoring. The local test uses privileged fixture observation for source assertions and the restricted service roles for clinical operations. A separate transport workstream owns authenticated automated delivery and its tests.
4. Obtain the hospital's approved terminology, feed policy, privileges, deployment verification and independent clinical/source authorization under [Issue #71](https://github.com/Opesware-Technologies/synqoria/issues/71). The module acceptance statuses remain unverified.
