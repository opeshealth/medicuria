# M15 transfusion start: compatibility evidence, before and after

Author-run engineering evidence, 2 December 2026. Not independently reviewed. No clinical or production authorization is claimed.

- Base: current `main` `0415168d314dcd12eda51e83e5be6a4115933307`. Repair: `42dacde66686eddb71534e9f1153a06e6055637c`.
- Audited commit `23c104dc325f992bc8723405c0994e284b18d279` (PR #516): `BloodStore.java` and V090 match `main` after the product rename, so `main` had the same defect.
- Windows 10, Microsoft OpenJDK 25.0.5, disposable loopback-only PostgreSQL 18.6 (Debian 18.6-1.pgdg13+2), runtime role `synqoria_operations_runtime` (no superuser, no BYPASSRLS), synthetic records only. The running desktop demo was not used.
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

## Not covered

- **Open finding, reproduced:** after issue, a NEW live crossmatch row with a non-accepted result was added without revoking the reserved row. ADMINISTER returned 200 and wrote one START. RESERVE refuses that combination; ISSUE and ADMINISTER look only at the reserved rows. Whether a later conflicting result must block is for the transfusion authority to decide. Until then the laboratory feed must revoke the superseded row.
- A withdrawal that commits after a START does not stop or flag the running transfusion. No such alert exists in M15.
- A withdrawal's `revoked_at` is written by the authority's own statement. If that statement was already waiting behind a start, its timestamp can be marginally earlier than its commit; the commit order is what V091 fixes.
- Refused starts return 409 and roll back. As with ISSUE, they leave no audit row.
- Browser workflow, real laboratory feed, real OIDC issuer, bedside devices, and production migration were not exercised.
