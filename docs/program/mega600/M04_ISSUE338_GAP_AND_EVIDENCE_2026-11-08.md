# M04 Issue #338 gap-and-evidence: encounters, admission, transfers, discharge, beds, clinical-core (worker 4)

Base: origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80`. Engineering evidence only. No production, clinical, security or hospital acceptance is claimed; every module-acceptance status stays `unverified`. No VPS was accessed and no real patient data was used; all fixtures are synthetic.

## (c) PR and source SHA
PR: filled in the PR body and the final report (branch `w4/m04-issue338`). Source SHA of the evidence below: the PR head recorded in the PR body.

Dependency: this PR carries one hunk from open PR #342 (M01, head `59023d9c`): `PatientExistence.requireActive`, byte-identical to #342, so whichever merges first the other merges without conflict. M04 calls it; it does not redefine it.

## Headline findings
1. **The missing serving process is the blocker for any browser run.** `services/clinical-core` has no HTTP server entry point (`HttpHandler` classes only; the Maven pom states it adds no application). Nothing can answer the BFFs' `MEDICURIA_CLINICAL_API_ORIGIN`. The production serving process needs four inputs that do not exist (`IdentityVerifier`, key custody, roster `PrivilegeSource`, `ClinicalEvidenceSource`) plus a queryable encounter index; those are security-critical deployer inputs and are out of M04's authority (listed as an interface checklist in section (h)).
2. **A TEST-ONLY synthetic composition root was built, evaluated safe, and isolated** (section (i)). It is the minimal server entry point asked for: `org.medicuria.testdeployment.SyntheticTestCompositionRoot.main`. It exists only under Maven profile `synthetic-test-deployment`; the default/production build does not compile it (CI asserts the classes are absent). The production profile therefore still has no composition root and fails closed.
3. **Finding for any real composition root:** the case aggregate's audit chain hashes command instants that PostgreSQL stores at microsecond precision. A nanosecond `Clock.systemUTC()` (Linux, JDK 25) makes the second command on an encounter fail (`SecurityException`, surfaced as 404) after reload. The server clock must be truncated to microseconds. Reproduced on this machine; the synthetic root does `Clock.tick(clock, 1 microsecond)`.
4. **Encounter and admission intake now call `PatientExistence.requireActive`** (merged, unknown, other facility/tenant refused with direct tests). Wired at the bed placement/transfer guard (`GatedPlacementGuard.PatientGate`, off by default so the historical constructors keep their behaviour) and at the synthetic encounter provisioning route. ADT consent/outcome intake is NOT yet gated (remaining gap G9).

## (a) Requirement -> source -> test -> status
Spec file: `registers/acceptance/specifications/M04.json`, 31 requirements. Status key: verified (requirement fully demonstrated), partial (real code and tests cover part), blocked (cannot be demonstrated without something not built or not authorised).

**Denominator: verified 0 / partial 20 / blocked 11 / total 31.** Nothing is marked verified because every requirement either depends on a screen not yet browser-tested, a production serving process, or clinical review.

| Requirement | Source paths | Test paths | Status and remaining work |
| --- | --- | --- | --- |
| M04-SPEC-LIFECYCLE | `longitudinal/EncounterActions.java`, `ClinicalCaseCore.java`; `db/migration/V024` (partial unique indexes: one occupant per bed, one bed per encounter) | `ClinicalVerticalBatchTest` (60 batches), `BedOccupancyPgIntegrationTest`, `SyntheticTestDeploymentPgIntegrationTest.admissionToDischargeRunsOn...` | partial: planned->active->discharge-planned->discharged and exclusive occupancy demonstrated on PG 18.6; transfer is bed-level only, accepted facility transfers are recorded not executed (cross-cell transfer not built) |
| M04-UX-PERSONAS | capability sets enforced in handlers (`bed:*`, `adt:*`, `encounter.*`) | `AdtWorkflowHttpPgIntegrationTest`, synthetic roster tests | partial: persona = capability set; no production roster (blocker 3) |
| M04-UX-WORKFLOW | `EncounterActions`, `BedOccupancyHttpHandler`, `AdtWorkflowHttpHandler`, `GatedPlacementGuard` | `SyntheticTestDeploymentPgIntegrationTest` (4 flow tests) | partial: admit, bed transfer, discharge plan then authorised discharge and "no bed on a failed reservation" demonstrated over HTTP on the real aggregate; encounter creation has only the synthetic provisioning route |
| M04-S01-FIELDS | none (aggregate is encrypted) | none | blocked: needs a queryable scoped encounter index (design decision, blocker 5) |
| M04-S01-ACTION | none | none | blocked: same |
| M04-S02-FIELDS | `app/workforce/clinical/LongitudinalReadWorkspace.tsx`, `LongitudinalHttpHandler` summary/audit | `tests/longitudinal_read_integration.test.mjs`, synthetic summary/audit assertions | partial: summary subset (stage, counts, audit head); identity banner, problems, orders, disposition not composed |
| M04-S02-ACTION | `page.tsx` longitudinal set | web tests only | partial: workspace read route; no browser run against a live cell |
| M04-S03-FIELDS | `encounter.request_admission` (reason), `approve_admission` | synthetic E2E | partial: reason, ward (via bed) and approval exist; infection precautions and payer reference are not modelled |
| M04-S03-ACTION | same | same | partial: API only, no screen |
| M04-S04-FIELDS | `apps/web/components/beds/BedBoard.tsx`, `BedOccupancyJdbc`, `V024` | `m01_m04_web.test.mjs`, `BedOccupancyHttpPgIntegrationTest` | partial: ward, bed, availability (in service), reservation; cleaning state and isolation constraints not modelled |
| M04-S04-ACTION | `propose_bed` + `BedOccupancyHttpHandler` assign | synthetic E2E (proposed bed enforced, other bed refused) | partial: reserve = propose then assign; no browser run |
| M04-S05-FIELDS | `BedBoard.tsx` S05, `AdtPanel.tsx`, `request_transfer/accept_transfer/record_accepted_transfer` | `AdtWorkflow*PgIntegrationTest`, synthetic bed-transfer | partial: bed transfer + receiving acceptance (maker-checker) in aggregate; handover and outstanding tasks are M10 (Issue #71) |
| M04-S05-ACTION | same | same | partial |
| M04-S06-FIELDS | `encounter.submit_discharge_plan` (plan text) | synthetic E2E | partial: plan text only; medications, pending results, follow-up are other modules |
| M04-S06-ACTION | same | same | partial: API only, no screen |
| M04-S07-FIELDS | `encounter.authorize_discharge`, `AdtWorkflowJdbc` outcome DISCHARGED bound to the aggregate | synthetic E2E (outcome refused until discharge authorised) | partial: authority text, time; signature is not an e-signature |
| M04-S07-ACTION | same | same | partial: API only, no screen |
| M04-FLOW-W01 | needs M01 S01/S03, M03, M05 wired | none | blocked: outpatient journey not composed; no serving process |
| M04-FLOW-W02 | needs M02 arrival linked to encounter provisioning | none | blocked: no scheduling->encounter interface |
| M04-FLOW-W06 | M04 legs exist; M10 S02/S03 gated | synthetic E2E covers M04-S03..S07 legs | partial: M10 legs blocked by Issue #71 |
| M04-PRINT-P08 | none (discharge summary renderer) | none | blocked: no renderer; clinical content from M05/M10 |
| M04-UX01 | `registers/canonical-screens.json`, existing routes | `tests/test_m04_*_contract.py` | partial: scope mapped; S01/S03/S06/S07 have no screen |
| M04-UX02 | `contracts/openapi/medicuria-m04-bed-occupancy-v1.json`, `...-adt-workflow-v1.json`, `...-m040506-restricted-v1.json` | `tests/test_m04_bed_contract.py`, `test_m04_adt_contract.py`, `test_m040506_route_parity.py` | partial: parity tests pass; no reviewed field dictionary or code systems; synthetic routes are deliberately not a product contract |
| M04-UX03 | n/a | n/a | blocked: no screenshots for the screens that exist; no serving process |
| M04-UX04 | n/a | n/a | blocked: same |
| M04-UX05 | WCAG audit 2026-11-08 covered S04/S05 only | `docs/certification/WCAG_AUDIT_2026-11-08.md` | blocked: no assistive-technology check; other screens absent |
| M04-UX06 | EN/FR strings in BedBoard/AdtPanel | `m01_m04_web.test.mjs` | blocked: no long-label/format run |
| M04-UX07 | stale/replay/denied paths at API level | PG tests (stale revision, replay, 401/403/404/409/422/503) | partial: no timeout/offline UI paths |
| M04-UX08 | scope from verified identity only; forged-header refusal; RLS | HTTP PG tests + `SyntheticTestDeploymentPgIntegrationTest.authenticationBoundary...`, cross-facility and IDOR assertions | partial: telemetry redaction, proxy expiry and export control not covered |
| M04-UX09 | n/a | n/a | blocked: needs qualified clinical review; none claimed |
| M04-UX10 | `m04-longitudinal-ci.yml` | CI | blocked: no real API integration, performance, downtime/recovery evidence |

Genuine remaining gaps (engineering): G1 queryable encounter index (S01); G2 screens S01/S03/S06/S07; G3 cleaning/isolation bed attributes; G4 cross-facility transfer; G5 discharge summary P08; G6 production serving process and its four security inputs; G7 browser/EN-FR/a11y runs; G8 outcome-event broker adapter; G9 `requireActive` on ADT consent/outcome intake and on the aggregate-side provisioning in production.

## (b) Tests and real results
Environment: Windows 10, JDK 25.0.5+8, Maven 3.9.16, PostgreSQL 18.6 (`m26-pg`), own database `w4_m04_338_synthetic_test` with V001-V046/V050 and every R0xx overlay applied, runtime login `medicuria_clinical_runtime` (NOSUPERUSER, NOBYPASSRLS, non-owner).

| Command | Result |
| --- | --- |
| `mvn -B -ntp clean test` in `services/clinical-core` (default profile, PG flag on) | 162 tests, 0 failures, 0 errors, 0 skipped; `target/classes/org/medicuria/testdeployment` absent |
| `mvn -B -ntp -Psynthetic-test-deployment test -Dtest='org.medicuria.testdeployment.*Test'` | 27 tests, 0 failures: `SyntheticDeploymentRefusalTest` 9, `SyntheticIdentityAndRosterTest` 8, `SyntheticIsolationTest` 4, `SyntheticTestDeploymentPgIntegrationTest` 6 |
| plain `javac` over `src/main` + `src/test` (what `tools/check_java_security.sh` does) | compiles |
| `python -m unittest tests.test_mega600_registers tests.test_m040506_route_parity tests.test_longitudinal_contract tests.test_m04_bed_contract tests.test_m04_adt_contract` | 32 OK |
| `python -m pytest tests/test_pg_skip_inventory.py` | 4 passed |

Acceptance tooling results are in the PR body (run after the register update). CI on the exact head is read and recorded in the PR body, not here.

## (d) Dependencies
#342 (`PatientExistence.requireActive`, identical hunk); M01 patient registry for real patient rows; roster, key custody, OIDC verifier, M32 consent source from the integration lead for any production serving process; Issue #71 for M10 handover/tasks.

## (e) Blocked vs unblocked workflows
Unblocked in synthetic testing only: see (f). Blocked: see (f) "DISABLED / NOT ENABLEABLE".

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Only inside an isolated test deployment, never with real patient data, via the test-only composition root. Exact configuration (all required; the process exits 78 with a stable code otherwise):

| Variable | Required value |
| --- | --- |
| `MEDICURIA_TEST_DEPLOYMENT` | exactly `true` |
| `MEDICURIA_SYNTHETIC_DATA_ACK` | exactly `I-ACKNOWLEDGE-SYNTHETIC-DATA-ONLY-NO-REAL-PATIENTS` |
| `MEDICURIA_PROFILE` | exactly `test-deployment` (any `prod/production/live/preprod` marker in `MEDICURIA_PROFILE`, `SPRING_PROFILES_ACTIVE`, `MEDICURIA_ENVIRONMENT`, `APP_ENV`, `NODE_ENV`, `DEPLOYMENT_ENVIRONMENT` refuses first) |
| `MEDICURIA_TEST_ISSUER` | `https://<host>` where the host has a label containing `synthetic` or `test` and ends `.invalid`, `.test`, `.example` or `.localhost`, and contains no real-IdP marker |
| `MEDICURIA_TEST_AUDIENCE` | `medicuria-synthetic-<name>` |
| `MEDICURIA_TEST_ISSUER_KID`, `_JWK_N`, `_JWK_THUMBPRINT` | operator-pinned public key of the synthetic issuer (kid `synthetic-test-...`); generate with `SyntheticTestKit generate-key`; the private key never goes to the server |
| `MEDICURIA_TEST_DATA_KEY_ID`, `MEDICURIA_TEST_DATA_KEY_B64` | `synthetic-test-key-...` and a random 32-byte key, base64; discard with the database |
| `MEDICURIA_TEST_ROSTER_FILE` | synthetic roster file (format in `SyntheticRoster`) |
| `MEDICURIA_TEST_DB_URL`, `_DB_USER`, `_DB_PASSWORD` | `jdbc:postgresql://host:port/<db containing synthetic or test>`; login must be NOSUPERUSER NOBYPASSRLS (checked at start) |
| `MEDICURIA_TEST_BIND` (default `127.0.0.1`), `MEDICURIA_TEST_PORT` (default 8480) | wildcard bind refused; non-loopback allowed and flagged in the banner |

Start: `mvn -Psynthetic-test-deployment compile` then run `org.medicuria.testdeployment.SyntheticTestCompositionRoot` with the PostgreSQL driver on the classpath. BFFs point `MEDICURIA_CLINICAL_API_ORIGIN` at it. Not verified: how the BFFs obtain and forward a bearer in a synthetic session (no browser run was made; testers mint a token with `SyntheticTestKit mint`, effective for 5 minutes because the repository's temporal fence requires fresh authentication).

Flows that ran green on the real code paths in this PR (HTTP, signed synthetic token, restricted role, FORCE RLS, AES-GCM aggregate): encounter provisioning (synthetic route); checkin, activate, assign clinician, request admission, approve admission (maker-checker), propose bed; ward and bed creation; ward ADMIT/TRANSFER grants; admission consent record; guarded bed assignment (privilege, consent, aggregate facts, proposed bed) with idempotent replay; bed transfer; submit discharge plan; authorise discharge; ADT outcome DISCHARGED propose/confirm (maker-checker) releasing the bed; census, throughput, length-of-stay; summary and audit reads; cross-facility and cross-patient refusals; revoked/expired/foreign-key/real-issuer tokens refused; merged, unknown and foreign-facility patients refused at encounter and bed intake.

Mounted but not exercised here: notes and observations commands of the same handler (M05/M06 evidence is in their PRs; observation writes refuse unless the observation governance guard is configured).

## DISABLED / NOT ENABLEABLE
| Flow | Reason |
| --- | --- |
| Any production use of the synthetic root | refuses outside the three switches; not compiled into the default build |
| M04-S01 encounter worklist | missing queryable encounter index (design approval needed) |
| Production serving process | missing production OIDC verifier, key custody, roster, M32 consent source (external inputs) |
| S03/S06/S07 screens | not built; backend ready |
| Cross-facility transfer, discharge summary print (P08), cleaning/isolation attributes | not built |
| M10 handover and inpatient tasks (W06 legs) | Issue #71 gate |
| W01 outpatient and W02 scheduled arrival journeys | missing cross-module interfaces |
| ADT consent/outcome patient-existence gate (G9) | not yet wired |

## (g) What the independent reviewer must verify
1. The default `mvn package` artifact contains no `org/medicuria/testdeployment` (CI step added; verify on the exact head).
2. No production source references the package (`SyntheticIsolationTest`) and nothing reads the mode from a request.
3. The gate order and allow-lists in `SyntheticDeploymentConfig`, the claim set in `SyntheticTestIdentityVerifier`, and that `SyntheticRoster` cannot mint a wildcard capability.
4. That "synthetic consent evidence" (roster-listed patient) is acceptable for test data and is not described anywhere as real consent.
5. The `GatedPlacementGuard.PatientGate` default (`NONE`) is acceptable for historical constructors, and that production must pass the gate.
6. The microsecond-clock finding, and that the one-hunk `PatientExistence` copy matches #342.

## (h) Interface list for the integration lead (production serving process)
`TrustedSessionAdmission.IdentityVerifier` (OIDC, JWKS pinning), `SessionEpochFence` (revocation), `TrustedSessionAdmission.PrivilegeSource` (roster with `adt:outcome:confirm-death` separate), `LongitudinalHttpHandler.ClinicalEvidenceSource` (M32 consent and purpose of use), `LongitudinalEnvelopeCrypto.KeyResolver` (KMS/HSM), a restricted-role `DataSource`, `BedOccupancyHttpHandler.ScopedConnections`, `new GatedPlacementGuard(new CaseStateGateway(new PersistenceStateLoader(persistence)), clock, patientGate)`, the same gateway for `AdtWorkflowHttpHandler`, a microsecond-truncated `Clock`, an encounter onboarding/provisioning path and the encounter index, and an `HttpServer` (or framework) mounting `/api/v1/clinical/adt`, `/api/v1/clinical/patients`, `/api/v1/clinical`. `SyntheticTestCompositionRoot.assemble` is the reference wiring with the synthetic stand-ins swapped out.

## (i) Design of the TEST-ONLY composition root (for the integration lead's review)
Judgement: safe and within M04's authority as an additive, non-default, fail-closed test harness; it does not weaken production because it is not compiled into it and replaces no production class. It would be UNSAFE if it were selectable at runtime, shipped in the default artifact, or accepted real issuers; each is prevented and tested.

| Concern | Control | Negative test |
| --- | --- | --- |
| Accidental enablement | three switches (exact `true`, exact acknowledgement phrase, exact profile `test-deployment`); allow-list not deny-list | wrong spellings, empty env, missing profile |
| Production profile | any production marker in six variables refuses first | `cannotBeEnabledInAProductionProfile...` |
| Real IdP | issuer allow-list (reserved TLD plus `synthetic`/`test` label) plus real-IdP marker deny list; audience, kids, data-key id carry `synthetic` | 18 issuer cases incl. google/microsoft/okta/http/port/userinfo |
| Not request-selectable | mode read once from the process environment; handler classes never read env, headers or query for mode | `SyntheticIsolationTest`, forged `X-Medicuria-Mode` header test |
| Identity | single pinned RSA key (modulus plus RFC 7638 thumbprint), strict header, closed claim set, `synthetic:true`, MFA, temporal fence, key validity window; reuses repository OIDC primitives | alg none, HS256, wrong kid/typ/jku, other key, tampered payload, wrong iss/aud, expired, future, extra claim, non-canonical ids |
| Privilege and revocation | closed roster file, no wildcard, exact (actor, tenant, facility), revoked or inactive refused | 16 roster cases, 4 token-vs-roster cases |
| Consent evidence | synthetic, only for roster-listed patients and held capabilities, 60 s | IDOR and capability tests |
| Database | restricted role verified at start (NOSUPERUSER, NOBYPASSRLS), database name must contain `synthetic` or `test` and not `prod/live/postgres` | superuser and plain-database refusals, no port left bound |
| Conspicuousness | banner to stderr and system logger; every response (including refusals) carries `X-Medicuria-Synthetic-Data-Only: true`; unauthenticated `/api/v1/clinical/synthetic/mode` lets a BFF detect it | banner and header tests |
| Packaging | excluded from the default compile and test compile; profile never active by default; CI asserts absence | `SyntheticIsolationTest`, CI step |
| Key custody | config-supplied synthetic key, NOT custody; data must be discarded with the database | key shape and id refusals |

Residual risks: the code exists in the repository and a determined operator who sets all three switches and supplies a synthetic-looking issuer gets a working test auth path, by design; the file-based private key written by `SyntheticTestKit generate-key` is not permission-restricted on all platforms; token replay (`jti`) is not tracked in the synthetic verifier.
