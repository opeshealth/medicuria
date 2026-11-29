# Allergy withdrawal between M07 and M26

The clinical allergy authority can withdraw an assessment while nutrition continues to use it. The service-boundary regression reproduced this at [main commit 0415168d](https://github.com/Opesware-Technologies/synqoria/commit/0415168d314dcd12eda51e83e5be6a4115933307). M07 and M26 ran on separate, newly created PostgreSQL 18.6 databases under restricted, non-owner roles. The test asserted FORCE RLS and NOBYPASSRLS for both tables. The test uses synthetic patients and an isolated M07 gate.

| Step | Observed on the canonical implementation |
| --- | --- |
| M07 explicitly assesses no known allergies | Its pull projection provides version 1. M26 applies it and acknowledges a replay without applying it twice. |
| M26 approves a diet and plans a meal | The affected meal is recorded as `PLANNED`. |
| M07 records an explicit unknown assessment | The authoritative list advances to version 2. The pull returns `NOT_FEEDABLE` with reason `UNKNOWN` and no transferable event. |
| M26 reads its committed state before its freshness limit | The snapshot still says no known allergies at version 1. The meal remains `PLANNED`. |

The probe exercises the two real service implementations with a test bridge that passes the existing feed payload. It does not verify HTTP authentication, broker transport, a facility deployment, physical preparation or delivery. No patient harm was observed.

## Reproduce

Use Java 25 and Maven. Put the PostgreSQL **18.6 server binaries** and a compatible `psql` client on PATH and run as an ordinary OS user. The runner creates its own password-protected cluster on loopback, creates two databases, uses the existing clinical migrations and nutrition fixtures, and stops the private server at exit. Run these commands from the repository root.

```sh
mvn -f services/clinical-core/pom.xml -B -ntp test-compile dependency:build-classpath -Dmdep.outputFile=target/allergy-withdrawal.classpath
mvn -f services/nutrition-core/pom.xml -B -ntp test-compile dependency:build-classpath -Dmdep.outputFile=target/allergy-withdrawal.classpath
python tools/verify_m07_m26_withdrawal.py
```

On the canonical implementation the Python test returns **2** and prints:

```text
GAP: M07 committed UNKNOWN v2 without a transferable event. M26 retains verified no-known v1 and the affected meal remains PLANNED.
```

Exit 0 requires a persisted newer withdrawal that blocks the affected meal and cannot be displaced by replay of the earlier assessment. Other setup or assertion failures exit 1. No clinical acceptance or hospital authorization follows from any probe result.

## Owner decision and release criteria

The ownership register assigns both modules to Original Claude. M07 remains subject to independent source and clinical review under [Issue #71](https://github.com/Opesware-Technologies/synqoria/issues/71). The [existing M26 owner proposal](../mega600/M26_ISSUE338_GAP_AND_EVIDENCE_2026-11-08.md#f2-proposed-additive-contract-change-allergyfeed-withdraw--unknown-not-implemented-m07-is-not-changed-here) requires the M07 owner to agree to the withdrawal vocabulary before changing the feed or its schema. Confirm that explicit `UNKNOWN` and `WITHDRAWN` invalidate prior knowledge, approve the producer/consumer deployment order, and identify the owner of guaranteed transport. Notification that a transfer failed must never silently restore an earlier assessment. The current M26 HTTP decoder rejects unknown fields. A producer-first rollout of an additive state field would fail against an old consumer.

The domain owner should update the existing M07 projection and M26 intake, schema, safety gates and OpenAPI contracts. Require atomic persistence of the new version, review holds on affected undelivered meals, audit and outbox; reject older source versions and conflicting event reuse. Verify that genuinely new reassessment recovers the patient safely, an unrelated patient and previously delivered meals are unaffected, and replay or restart cannot release a held meal. Exercise authorized feed transport, outage/retry, independently denied cell/facility, concurrent release and rollback before considering the integration verified. M07 and M26 acceptance statuses remain unverified.
