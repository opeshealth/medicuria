# M15 transfusion start: compatibility evidence, before and after

Author-run engineering evidence, 2 December 2026. Not independently reviewed. No clinical or production authorization is claimed.

- Base: current `main` `0415168d314dcd12eda51e83e5be6a4115933307`. Repair: `42dacde66686eddb71534e9f1153a06e6055637c`.
- Audited commit `23c104dc325f992bc8723405c0994e284b18d279` (PR #516): `BloodStore.java` and V090 match `main` after the product rename, so `main` had the same defect.
- Windows 10, Microsoft OpenJDK 25.0.5, disposable loopback-only PostgreSQL 18.6 (Debian 18.6-1.pgdg13+2), runtime role `medicuria_operations_runtime` (no superuser, no BYPASSRLS), synthetic records only. The running desktop demo was not used.
- Entry point: `POST /api/v1/operations/M15/units/{id}/actions` with `ADMINISTER`, through `BloodApi` (MockMvc, with a synthetic JWT placed in the security context; OIDC signature verification is upstream of this test).
- Every line below is the HTTP status followed by committed rows read on a separate administrator connection.

## Before: new tests on unmodified `main` code

`mvn -B -ntp -Dtest=BloodApiPgTest test`: 15 run, 6 failed, 0 errors, 0 skipped.

```
crossmatch-expired [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
crossmatch-withdrawn [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
grouping-expired [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
policy-withdrawn [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-start-first [withdrawalWaitedForStart=false, startRowsCommittedBeforeWithdrawal=0, startRecordedBeforeRevocation=true, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-withdrawal-first [startWaitedForWithdrawal=false, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-withdrawal-rolled-back [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
retry-after-later-withdrawal [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
valid-start-delivered-twice-concurrently [200, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
```

## Java recheck without V091

Same command: 15 run, 2 failed (both race tests), 0 errors, 0 skipped. A start racing a withdrawal in progress was still accepted, so the recheck alone is insufficient.

```
crossmatch-expired [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
crossmatch-withdrawn [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
grouping-expired [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
policy-withdrawn [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
race-start-first [withdrawalWaitedForStart=false, startRowsCommittedBeforeWithdrawal=0, startRecordedBeforeRevocation=true, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-withdrawal-first [startWaitedForWithdrawal=false, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-withdrawal-rolled-back [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
retry-after-later-withdrawal [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
valid-start-delivered-twice-concurrently [200, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
```

## After: recheck and V091

`mvn -B -ntp clean verify` in `services/operations-core`, fresh database with all 56 migrations and R001: **387 run, 0 failed, 0 errors, 0 skipped** (BloodApiPgTest 15, BloodWorkflowTest 4). `tools/assert_surefire_ran.py` reported all 41 required PostgreSQL classes executed. 0 of 145 tables lack FORCE RLS. The runtime role still holds SELECT only on `blood_patient_evidence` and `blood_compat_policy`.

```
crossmatch-expired [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
crossmatch-withdrawn [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
grouping-expired [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
policy-withdrawn [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
race-start-first [withdrawalWaitedForStart=true, startRowsCommittedBeforeWithdrawal=1, startRecordedBeforeRevocation=true, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-withdrawal-first [startWaitedForWithdrawal=true, 409, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
race-withdrawal-rolled-back [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
retry-after-later-withdrawal [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
valid-start-delivered-twice-concurrently [200, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
```

`valid-start-delivered-twice-concurrently` sends one command from two threads. The test also sends it a third time, sends new commands against the started unit (refused), and tries the start from another facility (404, nothing written).

## Second repair: contradictory results recorded without revoking the reserved row

Commit `80a1b0d8e508a0bb7e08b9d8533ad41ab0d8d6be`, after merging `main` `71b88d79a1bc0df7773ef0ecb55d15629fff9384`. Same environment and restricted role, new disposable PostgreSQL 18.6 databases. The sections above describe the first repair; V091 has changed since.

Rule, at ISSUE and at ADMINISTER, for unrevoked rows of the same patient, cell and facility:

- A grouping that differs from the policy's recipient group refuses with 409 `patient_grouping_conflict`.
- A crossmatch of this patient with this unit whose result is not the policy's accepted result refuses with 409 `crossmatch_incompatible`. It counts even when the policy does not require a crossmatch. If the policy names no accepted result, a recorded crossmatch cannot be interpreted and also refuses.
- A contradictory row counts while valid. If its `valid_from` is not older than that of the evidence relied on, it also counts after its validity ends. A later agreeing result does not cancel it. The laboratory resolves it by revoking the wrong row.

Basis: AABB *Standards for Blood Banks and Transfusion Services*, BSH *Guidelines for pre-transfusion compatibility procedures in blood transfusion laboratories*, and WHO *The Clinical Use of Blood*. The general principle applied is that a grouping discrepancy or incompatible crossmatch is resolved by the laboratory before the unit is released or transfused. They were not opened for this work and no clause is quoted; the Issue #71 reviewer must confirm the rule. There is no emergency-release path in M15 and none was added.

Before (new tests, first-repair code and V091): `BloodApiPgTest` 27 run, 9 failed, 0 errors, 0 skipped. The two issue tests failed on HTTP 200 where 409 was required, before their read-back line.

```
newer-incompatible-crossmatch [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
newer-incompatible-crossmatch-lapsed [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
reserved-crossmatch-corrected [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
newer-contradictory-grouping [200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-crossmatch-first [startWaitedForResult=true, 200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-grouping-first [startWaitedForResult=false, 200, null, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-start-before-crossmatch [resultWaitedForStart=true, startRowsCommittedBeforeResult=1, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-start-before-grouping [resultWaitedForStart=false, startRowsCommittedBeforeResult=0, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-replacement [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
unrelated-results [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
```

New Java with the previous V091: 27 run, 4 failed (both grouping races, and both withdrawal races because the two sides lock different keys). V091 and the Java check must ship together.

After, fresh database with all 56 migrations and R001, `mvn -o -B -ntp clean verify` in `services/operations-core`: **399 run, 0 failed, 0 errors, 0 skipped** (BloodApiPgTest 27, BloodWorkflowTest 4). `tools/assert_surefire_ran.py`: all 41 required classes executed. 0 of 145 tables lack FORCE RLS. The runtime role still holds SELECT only on both authority tables. `tests/m15_blood_web.test.mjs`: 4 passed.

```
newer-incompatible-crossmatch [409, crossmatch_incompatible, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
newer-incompatible-crossmatch-lapsed [409, crossmatch_incompatible, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
reserved-crossmatch-corrected [409, crossmatch_incompatible, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
newer-contradictory-grouping [409, patient_grouping_conflict, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
issue-newer-incompatible-crossmatch [crossmatch_incompatible, unit=RESERVED/v3 reservation=ACTIVE start=0 administerAudit=0 administerOutbox=0 audits=3]
issue-newer-contradictory-grouping [patient_grouping_conflict, unit=RESERVED/v3 reservation=ACTIVE start=0 administerAudit=0 administerOutbox=0 audits=3]
issue-optional-crossmatch-incompatible [crossmatch_incompatible, unit=RESERVED/v3 reservation=ACTIVE start=0 administerAudit=0 administerOutbox=0 audits=3]
issue-optional-crossmatch-uninterpretable [crossmatch_incompatible, unit=RESERVED/v3 reservation=ACTIVE start=0 administerAudit=0 administerOutbox=0 audits=3]
race-crossmatch-first [startWaitedForResult=true, 409, crossmatch_incompatible, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
race-grouping-first [startWaitedForResult=true, 409, patient_grouping_conflict, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
race-start-before-crossmatch [resultWaitedForStart=true, startRowsCommittedBeforeResult=1, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-start-before-grouping [resultWaitedForStart=true, startRowsCommittedBeforeResult=1, 200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
race-replacement [409, evidence_revoked_or_expired, unit=ISSUED/v6 reservation=ISSUED start=0 administerAudit=0 administerOutbox=0 audits=6]
unrelated-results [200, unit=ADMINISTERED/v7 reservation=ADMINISTERED start=1 administerAudit=1 administerOutbox=1 audits=7]
```

Concurrency: lock order is unchanged, unit first, then the advisory locks in sorted order. The key for laboratory rows is now the patient instead of each evidence row, and new rows take it too. A new crossmatch also locks the unit through its foreign key.

## Not covered

- A feed that revokes a row and then inserts a crossmatch for the same unit, in one transaction, can deadlock with a start. By design PostgreSQL then aborts one side: the start would return 503 and write nothing, or the feed must retry. Insert first, then revoke. Only the safe order is tested.
- RESERVE is unchanged. It refuses live contradictions, but the lapsed and not-required cases are first refused at ISSUE.
- Results recorded in another facility or cell are not visible to this check. A newer, stricter policy row does not block unless the reserved policy row is revoked.
- A contradictory result or a withdrawal that commits after a START does not stop or flag the running transfusion. No such alert exists in M15.
- A withdrawal's `revoked_at` is written by the authority's own statement. If that statement was already waiting behind a start, its timestamp can be marginally earlier than its commit; the commit order is what V091 fixes.
- Refused starts return 409 and roll back. As with ISSUE, they leave no audit row.
- Browser workflow, real laboratory feed, real OIDC issuer, bedside devices, and production migration were not exercised.
