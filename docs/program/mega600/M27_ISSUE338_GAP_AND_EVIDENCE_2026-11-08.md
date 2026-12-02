# M27 Mortuary and decedent release: Issue #338 gap and evidence (2026-11-08)

Engineering evidence only, synthetic data only. No clinical, legal, security, operational or production acceptance is claimed, and nothing here is "ready". Death confirmation (`adt:outcome:confirm-death`) is a separate authority and is not part of M27 or of this change.

* Started from origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80`. Source SHA: see the PR (reported in the PR and in the worker report, not repeated here to avoid a self-referential commit).
* Worker 3, module M27, branch `w3/m27-issue338`. Spec: `registers/acceptance/specifications/M27.json` (24 requirement ids). `registers/mega600/M27.json` does not exist, so there is no mega600 register to update.
* Migrations: none added (V040-V044 reserved, unused). The new reads use existing FORCE RLS tables and existing runtime SELECT grants.

## 1. What was recovered (not rebuilt)

| Area | Merged source | Evidence |
|---|---|---|
| Intake, identify, store, transfer, review, authorize, handover; idempotent commands, optimistic version, transactional audit and outbox | `MortuaryStore`, `MortuaryWorkflow`, `MortuaryApi` (7 routes + mortality-reference read from #249), `MortuaryModels` | `MortuaryStorePgIntegrationTest` (11), `MortuaryWorkflowTest` (4), `MortuaryApiPgTest` |
| Custody history, legal hold fence, release dual-check (`UNIQUE(case,stage)`, `UNIQUE(case,actor)`), immutable lifecycle, participant-bound proofs | V005-V010 | same, plus the new concurrency/DB backstop tests below |
| Screens M27-S01..S05, EN/FR, BFF routes | `MortuaryWorkbench.tsx`, `mortuary.module.css`, `apps/web/lib/mortuary-screen-catalog.json`, ops proxy | `tests/mortuary_screen_contract.test.mjs` |
| OpenAPI parity | `contracts/openapi/medicuria-m27-mortuary-v1.yaml` | `tests/test_m27_mortuary_contract.py` |
| M01 consumer of the M27 mortality reference | `MortalityReferenceClient` (clinical-core, #267) | unchanged here |

## 2. Genuine gaps closed in this PR

1. **M01 patient identity check before release.** New `PatientIdentityGate` seam consulted at REVIEW_RELEASE, AUTHORIZE_RELEASE and HANDOVER (after the legal-hold check, before any evidence is consumed, with the M01 read made BEFORE the case transaction. Only a VERIFIED, un-merged M01 identity passes. PROVISIONAL, MERGED, ABSENT, an unavailable M01, a thrown exception, a null answer and "not configured" all refuse the step and write nothing (the command id stays unconsumed, so the same command succeeds once the identity is VERIFIED). The verdict is folded into the audit evidence hash. Non-release steps and idempotent replays never call M01. Default is deny.
   * `M01HttpPatientIdentityGate` consumes the EXISTING contract `GET /api/v1/clinical/patients/{id}` (`PatientRegistryHttpHandler`), keeps only `identityStatus` and the echoed `patientId`, never retains or logs demographics, server-side bearer, https (loopback http for tests), no redirects, 256 KiB body cap, bounded time, exact echo required.
   * **Assumptions the reviewer must confirm:** (a) the pseudonymous `decedentRef` held by M27 is the M01 patient id (there is no other mapping on the platform, see `M01_FOLLOWUPS_2026-11-08.md`); (b) a PROVISIONAL M01 identity is NOT sufficient for release (a policy choice made fail-closed; relaxing it is a one-line change in `patientIdentityForRelease`); (c) the service credential's M01 scope matches the case facility (M01 itself enforces that and answers ABSENT otherwise). M01 `PatientExistence` is a Java class inside clinical-core and cannot be called across services, so the HTTP read contract is the only existing interface.
   * **No lock across the network call (coordinator decision).** For release-critical steps `observeIdentity` runs a short read-only scoped transaction (permission, scope, state and version validated with the same pure decision; idempotent replays skip M01 entirely), then asks M01 with no database transaction open. The observed status and fetched-at are carried into the case transaction, which requires the observation to be for the same decedent and no older than `medicuria.ops.mortuary.patient-gate.max-age-seconds` (default 15, allowed 1..120; `patient_identity_stale` otherwise, mapped to 503), and folds status and fetched-at into the audit hash. The in-transaction legal-hold check and evidence revalidation are unchanged. Requests that cannot succeed (wrong permission, stale version, wrong state) never reach M01. The verdict and fetched-at are bound through the audit hash only (a digest, not separately queryable); no migration was added for them.
   * **Residual TOCTOU, not removable here:** M01 and M27 are separate services with separate databases, so M01 can merge or change the identity between the M01 read and the M27 commit. The freshness window bounds the gap (default 15 s) but cannot make it zero; a later M01 merge after release is not detected by M27.
   * Configuration (`MortuaryConfig`): `medicuria.ops.mortuary.patient-gate.mode` (environment spelling `MEDICURIA_OPS_MORTUARY_PATIENT_GATE_MODE`, tested) = `deny` (default), `m01-http` (needs `.base-uri` and `.token`), `synthetic-unlinked`. Any other value, including empty, fails startup.
   * **Synthetic start-up guard (coordinator decision, same markers as the M04 synthetic root in PR #346).** `synthetic-unlinked` refuses to start unless ALL hold: `MEDICURIA_TEST_DEPLOYMENT=true`, `MEDICURIA_SYNTHETIC_DATA_ACK=I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS`, `MEDICURIA_PROFILE=test-deployment`, no `prod/production/live/preprod` marker in `MEDICURIA_PROFILE`, `SPRING_PROFILES_ACTIVE`, `MEDICURIA_ENVIRONMENT`, `APP_ENV`, `NODE_ENV`, `DEPLOYMENT_ENVIRONMENT`, and a datasource database name (`spring.datasource.url`, from `MEDICURIA_OPS_JDBC_URL`) containing `synthetic` or `test` and none of `prod`, `live`, `postgres`. Negative tests cover each marker, and the environment-variable spellings are tested through a system-environment property source. This is a start-up string guard, not proof that data is synthetic.
2. **P17 custody/release record data model, SAMPLE_ONLY.** New `GET /api/v1/operations/M27/cases/{id}/release-record` (`m27:review`): case, custody events, approvals, active-hold count and a SHA-256 over those fields. `documentStatus`/`watermark` are always `SAMPLE_ONLY`, `issuable` always false, `signatureStatus` always `UNVERIFIED`, with the four blockers carried over from the template catalogue (template, legal review, signatures, retention). Read-only; nothing is issued, signed or stored. Shown on M27-S05 with a "Print sample preview" button (browser print only). The death record reference is not in the model (custody evidence references are, exactly as in the existing custody read).
3. **Counts-only register report.** New `GET /api/v1/operations/M27/cases/reports/summary` (`m27:review`, because it includes active-hold counts): cases by state, occupied bays, awaiting release authorization, active legal holds, oldest unreleased received time. No identifiers. Shown on M27-S01.
4. **UI/UX v1.1 field gaps.** S01 register rows now show decedent reference, received time, storage, identification and release status (previously case/state/storage only). S04 shows the release dual-check status (first review recorded, second authorization recorded, different people, no active hold) computed from stored approvals and holds; the server re-checks everything on submit. EN/FR messages for the five gate refusals.
5. **Synthetic-data enablement.** Documented scripts (`services/operations-core/synthetic-data/m27/*.sql`) that stand in for the independent authorities and the workforce roster, each refusing to run unless `medicuria.synthetic_only=yes` is set, tested through the restricted runtime role (`MortuarySyntheticSeedPgTest`).
6. **Test gaps.** No true concurrency test existed. Added real races (below) and an HTTP-level test of the new routes and the 503 mapping. One existing test inserted a fixed-UUID roster row without `ON CONFLICT` and failed on any re-run against a persistent database; made idempotent. The contract test's record-field parser split generic arguments such as `Map<String,Long>`; fixed.

Shared-file edits (documented leases): `apps/web/app/api/operations/proxy/[...segments]/route.ts` (new `proxy slot M27` block, two read-only GET regexes, no write route); `services/operations-core/.../OperationsErrors.java` (two codes mapped to 503); `.github/workflows/m27-pg18-rls-integration.yml` and `m27-web-build.yml` (test lists only); `tools/pg_required/ops-m27-mortuary.txt`.

## 3. Requirement-to-source-to-test table (24 spec ids)

Status key as in the M22 record: verified = backend behaviour exercised by automated tests on real PostgreSQL 18.6 as the restricted runtime role, no known open gap in that requirement; partial = built, but evidence or behaviour incomplete (reason given); blocked = needs an external reviewer, lane or decision. No register status was changed from `unverified` (that needs independent review).

| Spec id | Source paths | Test paths | Status |
|---|---|---|---|
| M27-SPEC-LIFECYCLE | `MortuaryWorkflow`, `MortuaryStore`, V005-V010 | MortuaryWorkflowTest, MortuaryStorePgIntegrationTest (`completeM27ReleaseRequiresCustodyTwoApproversAndIndependentHandover`), MortuaryConcurrencyPgTest | verified (proof issuance and M01 are external inputs, see section 6) |
| M27-UX-PERSONAS | `m27:*` permissions (`MortuaryWorkflow.permissions`), workforce grants | role-denial cases in MortuaryApiPgTest, MortuaryRecordAndReportPgTest | partial: permission to persona (mortuary officer, release approver) mapping not reviewed |
| M27-UX-WORKFLOW | as lifecycle | as lifecycle, MortuaryReleaseGatePgTest | verified (backend) |
| M27-S01-FIELDS | `MortuaryWorkbench.tsx` register rows, `CaseView` | tests/m27_issue338_contract.test.mjs (strings), tsc | partial: decedent ID, received time, storage, identification and release status now rendered; no browser run |
| M27-S01-ACTION | select case, custody timeline (`/cases/{id}/custody`) | MortuaryApiPgTest, tsc | partial: no browser run |
| M27-S02-FIELDS | S02 intake form (identity evidence, originating unit, authorizing document, belongings seal, receiving staff) | mortuary_screen_contract.test.mjs | partial: identity evidence and authorization are references to independently issued proofs, not uploads; no browser run |
| M27-S02-ACTION | `POST /cases`, `MortuaryStore.receive` | MortuaryStorePgIntegrationTest, MortuaryApiPgTest, MortuarySyntheticSeedPgTest | verified (backend) |
| M27-S03-FIELDS | S03 store/transfer forms (destination, seal, condition, receiving staff), current storage and time on the timeline | as above | partial: current storage is shown but not inside the form; time is server-set; condition is a code, not free text by design; no browser run |
| M27-S03-ACTION | `POST /cases/{id}/actions` STORE/TRANSFER | MortuaryStorePgIntegrationTest (bay exclusivity, binding), MortuaryConcurrencyPgTest (bay race) | verified (backend) |
| M27-S04-FIELDS | authority, recipient, dual-check list, approvals, holds | tests/m27_issue338_contract.test.mjs, tsc | partial: "required documents" exist only as independently issued proof references, no document checklist; no browser run |
| M27-S04-ACTION | REVIEW_RELEASE, AUTHORIZE_RELEASE | MortuaryStorePgIntegrationTest, MortuaryReleaseGatePgTest, MortuaryConcurrencyPgTest (approver race, `UNIQUE(case,actor)` from the runtime role) | verified (backend) |
| M27-S05-FIELDS | handover form (recipient, authority, witness, belongings receipt, receipt), custody timeline time, audit, P17 preview | as above | partial: no browser run |
| M27-S05-ACTION | HANDOVER | MortuaryStorePgIntegrationTest, MortuaryReleaseGatePgTest, MortuaryConcurrencyPgTest (handover race) | verified (backend) |
| M27-PRINT-P17 | `MortuaryStore.releaseRecord`, `ReleaseRecordView`, S05 preview | MortuaryRecordAndReportPgTest, MortuaryApiPgTest, tests/m27_issue338_contract.test.mjs | partial: SAMPLE_ONLY data model and browser-print preview only; issuance blocked by legal review, signatures, retention and printer media (catalogue release flags) |
| M27-UX01 scope | five canonical screens, no duplicate routes | tests/mortuary_screen_contract.test.mjs, tests/ops_proxy_extension_slots.test.mjs | partial |
| M27-UX02 contracts | OpenAPI (now 9 routes) | tests/test_m27_mortuary_contract.py (5) | partial: no independent field-dictionary or permission-matrix review |
| M27-UX03 visual | none | none | blocked: no screenshots at registered sizes |
| M27-UX04 responsive | CSS media rules only | none | blocked: no 320px/zoom/keyboard evidence |
| M27-UX05 accessibility | labelled controls, live region, `lang`, `role="note"` on the watermark; WCAG audit PR (automated) | tsc, axe run by another PR | partial: no screen-reader check, new S01/S04/S05 blocks not re-audited |
| M27-UX06 localization | EN/FR strings incl. new gate messages | tests/m27_issue338_contract.test.mjs | partial: not every string is translated; no native-speaker review |
| M27-UX07 workflow paths | stale, denied, replay, race, gate refusal with retry | MortuaryStorePgIntegrationTest, MortuaryReleaseGatePgTest, MortuaryConcurrencyPgTest | partial: cancellation, correction, timeout and offline paths absent |
| M27-UX08 security | scope from verified grant, FORCE RLS, wrong role, cross-facility, forged scope in JWT | MortuaryApiPgTest, MortuaryRecordAndReportPgTest, MortuaryStorePgIntegrationTest | partial: no cross-tenant test across different cells, proxy expiry and export control not tested |
| M27-UX09 clinical safety | identity, witness, belongings controls in code | tests above | blocked: qualified clinical/legal review and independent security review not done |
| M27-UX10 operations | none | none | blocked: no representative-load, outage or recovery test, not run against a deployed API |

Denominators: verified 6 / partial 14 / blocked 4 / total 24. Module-register status unchanged (every requirement `unverified`).

## 4. Tests run (exact)

* Environment: Windows, JDK 25.0.5+8, Maven 3.9.16, Docker `m26-pg` PostgreSQL 18.6 (Debian), own database `w3_m27_338` with all `services/operations-core/db/migration/V0*.sql` applied in name order (ON_ERROR_STOP), runtime role `medicuria_operations_runtime` (NOSUPERUSER NOBYPASSRLS, non-owner), `MEDICURIA_OPS_PG_TEST=1`.
* Baseline on origin/main before changes: `Mortuary*` 17/17 (Api 2, Store 11, Workflow 4).
* After changes, `mvn -B -ntp -q test` in `services/operations-core`: 230 tests, 0 failures, 0 errors, 0 skipped (surefire XML summed) on a freshly created database (a second run on the same database fails fixed-UUID roster inserts of OTHER modules' tests, M21/M23/M25/M29; not M27, not caused by this change). M27 classes: M01HttpPatientIdentityGateTest 6, MortuarySpringWiringTest 5, MortuaryReleaseGatePgTest 7, MortuaryRecordAndReportPgTest 3, MortuaryConcurrencyPgTest 6, MortuarySyntheticSeedPgTest 2, MortuaryApiPgTest 3, MortuaryStorePgIntegrationTest 11, MortuaryWorkflowTest 4. `tools/assert_surefire_ran.py` with `tools/pg_required/ops-m27-mortuary.txt`: all 6 required PG classes executed, none skipped.
* `node --test tests/` whole directory: 595 pass / 19 fail; the identical 19 failures occur on an untouched origin/main checkout (609 tests, 590 pass), none involve M27.
* `tools/verify_module_acceptance.py`, `tools/refresh_acceptance_status.py --check`, `tools/verify_acceptance_crosswalk.py`, `tools/check_acceptance_pr_updates.py origin/main`, `tests/test_mega600_registers.py` (11): all pass.
* `python -m unittest tests.test_m27_mortuary_contract`: 5 tests OK.
* `node --test tests/m27_issue338_contract.test.mjs tests/mortuary_screen_contract.test.mjs tests/ops_proxy_extension_slots.test.mjs`: 11 pass, 0 fail.
* `tsc -p` (strict, scratch config) over `MortuaryWorkbench.tsx`: no errors. The Next build and a Chromium run were NOT performed.
* The synthetic scripts were also run with real `psql` (`docker exec ... psql -v`), including the refusal without the flag.
* Exact commit, CI results and artifact links: in the PR.

## 5. Real-database coverage added (restricted NOBYPASSRLS role, FORCE RLS)

* Wrong role: release record and summary refuse `m27:read`-only and `m27:intake`/`m27:audit` actors; gate tests run each release step with the correct permission.
* Cross-facility: another facility gets `not_found` for the record, a zero summary, and cannot see this facility's bays; HTTP-level IDOR for the new routes.
* Concurrency (real parallel connections, outcome checked in the database): 3 simultaneous intakes of one decedent -> 1 case; 4 simultaneous identical commands -> one audit event, identical answers; 2 approvers on one step -> 1 approval, 1 stale refusal; 2 handovers -> 1 release, 1 handover custody event; 2 cases racing for one bay -> 1 occupant; the same actor inserting both release stages directly as the runtime role -> unique violation.
* Gate: each non-VERIFIED verdict refuses without any audit/review/command row; retry of the same command succeeds after VERIFIED; a gate that throws or returns null is UNAVAILABLE; identity MERGED after review blocks authorize, ABSENT after authorization blocks handover and leaves the case unchanged; default store denies release but allows intake/identify/store; replay does not re-ask M01.

## 6. Dependencies, blocked and unblocked workflows

Dependencies: OIDC issuer/audience and the workforce roster (`medicuria_operations.workforce_grants`), the independent authority role that writes `mortuary_authority_evidence` and `mortuary_legal_holds`, M01 `GET /api/v1/clinical/patients/{id}`, the template catalogue (P17 SAMPLE_ONLY).

### SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

Configuration needed: operations-core running with its normal OIDC/JDBC settings against a database holding only synthetic data, the runtime role `medicuria_operations_runtime`, and `MEDICURIA_OPS_MORTUARY_PATIENT_GATE_MODE=synthetic-unlinked` (or the property `medicuria.ops.mortuary.patient-gate.mode`), together with `MEDICURIA_TEST_DEPLOYMENT=true`, `MEDICURIA_SYNTHETIC_DATA_ACK=I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS`, `MEDICURIA_PROFILE=test-deployment` and a database whose name contains `synthetic` or `test` (the service refuses to start otherwise). Seed with the scripts in `services/operations-core/synthetic-data/m27/` run as the admin role with `PGOPTIONS="-c medicuria.synthetic_only=yes"`: roster per synthetic actor, `m27_synthetic_incoming_proofs.sql` per decedent, `m27_synthetic_case_proof.sql` per step (case id, step, case version as shown in the script header), `m27_synthetic_legal_hold.sql` for holds.

| Flow | Needs | Evidence |
|---|---|---|
| Intake with four independent proofs and an independent on-shift receiver | roster + incoming proofs script | PG tests, seed test |
| Identify, store in a bay, transfer between bays | case proof script per step | PG tests |
| Legal hold placed (script), visible on S04, blocks release steps; rescission | hold script | PG tests |
| Release review, second authorization by a different person, witnessed handover, belongings return | case proof scripts, `synthetic-unlinked` gate | PG tests |
| Registers: case list, custody history, approvals, holds, audit, mortality reference for M01 | grants for `m27:read`, `m27:review`, `m27:audit`, `m27:mortality_reference` | PG tests |
| Counts-only summary (S01) and P17 SAMPLE_ONLY preview (S05) | `m27:review` | PG + string tests |
| M01 identity gate with a real or fake M01 over HTTP | `mode=m01-http`, base URI, token | adapter tested against a loopback fake only |

### DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| Production proof issuance (legal death, identity, authorization, bay safety, recipient verification, handover receipt) | External institutional authorities are not integrated; only the synthetic scripts stand in. Missing external input. |
| Death confirmation | `adt:outcome:confirm-death` is a separate authority, out of M27. |
| M01 identity gate against a real M01 in a deployment | BLOCKER: the decedentRef to patient mapping is an unresolved platform decision, and `PatientRegistryHttpHandler` has no production OIDC/database wiring. `mode=m01-http` is built and fake-tested only. Default `deny` stays and blocks release. |
| Issuing or signing P17 or DOC-M27-01/02/04/05/06/07 | Catalogue marks all SAMPLE_ONLY: legal review, signature verification, retention policy and printer media outstanding. DOC-M27-01/02/04/05/06/07 have no data binding at all. |
| Placing or lifting a legal hold from the M27 UI/API | No such API by design (authority role only). |
| Native mobile M27 | No native M27 screens exist; not reviewed. |
| Outbox consumers for `mortuary_outbox` events | Rows are written; no consumer is built or enabled here. |
| Clinical/legal use with any real decedent | Not reviewed (UX09, UX10 blocked). |

## 7. What the independent reviewer must verify

1. The gate assumptions in section 2.1: decedentRef = M01 patient id is an UNRESOLVED platform decision (default deny stays and is a blocker); PROVISIONAL refusing release was confirmed by the coordinator; credential scope equals case facility. Also the residual TOCTOU above.
2. That the `synthetic-unlinked` start-up guard (string markers only) is adequate for the VPS.
3. That the P17 model and the S05 preview cannot be mistaken for an issued record (watermark, status, blockers), and that custody evidence references appearing in it match the privacy intent.
4. The S01/S04/S05 UI changes in a browser (not run here): keyboard order, 320 px reflow, EN/FR text, print preview.
5. Summary and record permission `m27:review` was confirmed by the coordinator.
6. Independently re-run the PG suite, and check the concurrency tests do exercise real parallelism on their database.
