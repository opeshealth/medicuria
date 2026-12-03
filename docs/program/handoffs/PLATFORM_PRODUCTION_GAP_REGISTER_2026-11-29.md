# MEDICURIA hospital production gap register

**29 November 2026 · Release decision: DENIED.** The original platform source review used [main at 9b136449](https://github.com/Opesware-Technologies/medicuria/commit/9b136449b5e5dd0f085f9282f5db0e6a4c04d5bc). The acceptance register records 0 of 40 modules with complete independently reviewed specification coverage, 0 engineering acceptances and 0 clinical production authorizations. It contains 1,819 module entries, 72 platform entries and 12 shared-screen entries. An unverified entry records evidence still owed. Many features already run.

This is a source and evidence audit of 40 modules and the 261 registered screens. It records confirmed implementation findings, site dependencies and open verification work. Its workflow inventory lists each primary screen action and all 14 named cross-module journeys. It does not establish a successful end-to-end run for each action. Newly discovered requirements belong in the existing acceptance matrices and this register until closure.

[Module findings and screen actions](#module-findings-and-workflow-inventory) · [Security and resilience](#security-and-resilience) · [Cross-module journeys](#fourteen-cross-module-journeys) · [Test results](#platform-release-evidence)

## Hospital deployment decision for 30 November

**HOLD for hospital production.** The requested destination is a hospital under its site release authority. A site change ticket, commissioned module list, independently approved candidate and release window have not been supplied to this workstream. The platform register continues to record DENIED. The following table describes the original repair candidates and their local evidence. The dated update below identifies subsequent hosted results and the observed integration state.

| Module and PR | Corrected behavior and evidence | Remaining release dependency |
| --- | --- | --- |
| [M06 observations, #482](https://github.com/Opesware-Technologies/medicuria/pull/482) | The original gateway accepted a verified-source claim while the device registry was unavailable. The updated gateway checks the device stored on the scoped observation before claiming, submitting and approving device verification. Local results were 57/57 JUnit tests including 43 restricted-role PostgreSQL cases, 60/60 standalone domain scenarios, 37/37 Node checks and 29/29 Python tests. | The registry fixture establishes enrollment behavior. The facility must still prove the signed measurement belongs to the patient at measurement time. Existing historical claims retain their original provenance. |
| [M10 nursing handover, #479](https://github.com/Opesware-Technologies/medicuria/pull/479) | Real M10 HTTP and M24 Spring HTTPS/OIDC ran against PostgreSQL 18.6 with distinct restricted roles. An authorized handover stored the exact shift. Wrong scope, withdrawn or overlapping shifts and missing session credentials denied the action. 30/30 Java tests, including 22 database tests, 19 Python and 5 Node checks passed. | Commission the site HR origin, credential rotation and immediate withdrawal, then verify a witnessed handover on the facility roster. |
| [M13 pharmacy recovery, #483](https://github.com/Opesware-Technologies/medicuria/pull/483) | A lost M08 stop-confirmation reply can be retried after a pharmacy process restart. A later authorized worker preserves the original resolver. In the regression there was one peer confirmation and no physical dispense or stock movement. 69/69 Java tests, including 14 real two-service cases, 22 Python, 33 Node and 15 Chrome groups passed. | Apply the reviewed pharmacy V006 migration, qualify the scoped sweep invocation and test with site credentials. |
| [M28 analytics ingestion, #485](https://github.com/Opesware-Technologies/medicuria/pull/485) | A fixed sweep boundary and a durable timestamp/UUID cursor let the existing feed advance past a full overlap page and resume after restart. All 18 Java tests passed, including restricted PostgreSQL, real M28 HTTP delivery and an upgrade from the previous database version. | Apply analytics-feed V002 and qualify source readers, scheduler, site identity, and privacy across repeated cohort releases. |
| [M29 facility hierarchy, #481](https://github.com/Opesware-Technologies/medicuria/pull/481) | The original impact calculation returned zero descendants for a fixture containing 521. The corrected result includes all 521 while the browsable list stays bounded. All 17 PostgreSQL and 9 UI/contract tests passed. | Independently review the scoped impact and publication behavior at the candidate SHA. |
| [M32 privacy workspace, #486](https://github.com/Opesware-Technologies/medicuria/pull/486) | After session expiry the old page retained a sensitive table and detail. Fixed pages clear private data, drafts and dialogs. A denied command triggers a fresh read authorization before redisplay. Ten Chrome groups with a controlled backend, 14 Node checks and 17 Java tests including 12 on PostgreSQL 18.6 passed. | Verify expiry, logout and permission changes with the commissioned identity and privacy providers. |
| [M34 audit, #484](https://github.com/Opesware-Technologies/medicuria/pull/484) | All 16 audit operations are documented. 14/14 service tests including 9 database cases, 3 contract tests and 11 Node checks passed. Normal desktop demo sign-in produced 13 successful authenticated reads out of 14 across six fresh sessions. | The first 503 could not be reproduced in the final 12 requests. Its cause remains unknown. Independent archival signing, hold authority and site retrieval remain open. |
| [M35 interoperability, #480](https://github.com/Opesware-Technologies/medicuria/pull/480) | The contract covers all 19 Spring operations. It distinguishes a successful worker invocation from a completed delivery. 48/48 service tests, including 23 restricted-role database cases, plus 4 contract and 5 frontend checks passed. | Qualify the commissioned partners and credentials, including real acknowledgements, drop/retry behavior and clinical mappings. |

### Hosted engineering and outstanding site work

**Repository and integration status, 29 November 2026 at 17:36 UTC.** The canonical repository transferred to **Opesware-Technologies/medicuria** (GitHub repository ID `R_kgDOVd-ZPQ`). Before transfer, the spending limit prevented some jobs from starting. Hosted checks now execute, and main had reached `acf87771ea1f0e6df82e2ff86538635ed18b53bc` at this observation. The merge records below distinguish tested PR heads from their merge commits. Independent whole-spec and hospital release decisions remain pending. [Canonical main at this observation](https://github.com/Opesware-Technologies/medicuria/commit/acf87771ea1f0e6df82e2ff86538635ed18b53bc) · [Historical zero-step run](https://github.com/Opesware-Technologies/medicuria/actions/runs/46274252933/job/141381813633)

**Changes on main**

| Integrated change | Tested PR head | Passed hosted checks | Merge commit |
| --- | --- | --- | --- |
| [#480 M35 interoperability](https://github.com/Opesware-Technologies/medicuria/pull/480) | [de9cec72](https://github.com/Opesware-Technologies/medicuria/pull/480/checks) | 12/12 | [f5bd1302](https://github.com/Opesware-Technologies/medicuria/commit/f5bd1302cc126bf11e81d07a77bae44cdf34bab4) |
| [#481 M29 facility hierarchy](https://github.com/Opesware-Technologies/medicuria/pull/481) | [0f99cef0](https://github.com/Opesware-Technologies/medicuria/pull/481/checks) | 24/24 | [56b82904](https://github.com/Opesware-Technologies/medicuria/commit/56b82904ff5ecd88cf807ee21a4105117202242d) |
| [#482 M06 observation provenance](https://github.com/Opesware-Technologies/medicuria/pull/482) | [f674656b](https://github.com/Opesware-Technologies/medicuria/pull/482/checks) | 23/23 | [8eacb458](https://github.com/Opesware-Technologies/medicuria/commit/8eacb458990a575e72c42cab60f8e001194bd3bb) |
| [#484 M34 audit contract](https://github.com/Opesware-Technologies/medicuria/pull/484) | [f6965cbc](https://github.com/Opesware-Technologies/medicuria/pull/484/checks) | 12/12 | [13bdb162](https://github.com/Opesware-Technologies/medicuria/commit/13bdb162364f3b9976e35cd06a7f05b739d669ae) |
| [#487 Transactional migration receipts](https://github.com/Opesware-Technologies/medicuria/pull/487) | [e512864f](https://github.com/Opesware-Technologies/medicuria/pull/487/checks) | 15/15 | [4832241f](https://github.com/Opesware-Technologies/medicuria/commit/4832241f17af799dff7413c410a7ddc7afb3d37d) |
| [#489 M10 scoped roster commissioning](https://github.com/Opesware-Technologies/medicuria/pull/489) | [52d6252e](https://github.com/Opesware-Technologies/medicuria/pull/489/checks) | 15/15 | [05aa8ab1](https://github.com/Opesware-Technologies/medicuria/commit/05aa8ab1b2848a1197ed7ddc520f2a802d821298) |
| [#490 Offline OS packages](https://github.com/Opesware-Technologies/medicuria/pull/490) | [38ee9619](https://github.com/Opesware-Technologies/medicuria/pull/490/checks) | 13/13 | [40c21f10](https://github.com/Opesware-Technologies/medicuria/commit/40c21f10803ef663dab3c99ca8ddb511f535eb76) |
| [#491 Encrypted recovery drill](https://github.com/Opesware-Technologies/medicuria/pull/491) | [3081bff6](https://github.com/Opesware-Technologies/medicuria/pull/491/checks) | 17/17 | [7b192e75](https://github.com/Opesware-Technologies/medicuria/commit/7b192e75bd75cf822746d5fda72ccd4b043ada19) |
| [#492 Identity database preflight](https://github.com/Opesware-Technologies/medicuria/pull/492) | [b42ae670](https://github.com/Opesware-Technologies/medicuria/pull/492/checks) | 16/16 | [83dac3c2](https://github.com/Opesware-Technologies/medicuria/commit/83dac3c2226760f96c8a0b82e4944a6df1f6a546) |
| [#493 Audit relay commissioning](https://github.com/Opesware-Technologies/medicuria/pull/493) | [55a1e311](https://github.com/Opesware-Technologies/medicuria/pull/493/checks) | 13/13 | [fa86097f](https://github.com/Opesware-Technologies/medicuria/commit/fa86097fa139e828ce8babbae9e9c7f7eb77f4d2) |
| [#494 Hosted CI baseline](https://github.com/Opesware-Technologies/medicuria/pull/494) | [8cdc699c](https://github.com/Opesware-Technologies/medicuria/pull/494/checks) | 21/21 | [8eedf350](https://github.com/Opesware-Technologies/medicuria/commit/8eedf350a0c252837de46024ebc473a31e8cb3d7) |
| [#495 Shared JVM trust configuration](https://github.com/Opesware-Technologies/medicuria/pull/495) | [eee7b825](https://github.com/Opesware-Technologies/medicuria/pull/495/checks) | 15/15 | [058d814b](https://github.com/Opesware-Technologies/medicuria/commit/058d814b3d2310614fb8d6cde6bec49cbc0aa264) |
| [#497 35 operations screen contracts](https://github.com/Opesware-Technologies/medicuria/pull/497) | [1174fe62](https://github.com/Opesware-Technologies/medicuria/pull/497/checks) | 10/10 | [7339bf77](https://github.com/Opesware-Technologies/medicuria/commit/7339bf771b9f5220b8d530d9672f74b9a97d3f9d) |

The all-green M40 and identity database runs used private PostgreSQL clusters. The site must still measure recovery, exercise its own issuer, verify scoped credentials and authorize release. The details below link the implementation tests performed before the merge batch. PR #497 updates one assertion to match the bilingual staff workflow warning and retains all 35 screen contracts. [Actual 35-screen workflow](https://github.com/Opesware-Technologies/medicuria/actions/runs/46289860478)

**Open engineering candidates at this observation**

| PR | Candidate head | Hosted status | What remains |
| --- | --- | --- | --- |
| [#478](https://github.com/Opesware-Technologies/medicuria/pull/478) | [4305ac1e](https://github.com/Opesware-Technologies/medicuria/pull/478/checks) | 15/45 passed, 30 pending | The attendance home had queried HR when the workforce role was denied. The new head gates discovery on signed-in, navigable HR state. The corrected local Chrome suite passed 216 assertions across 28 workspace scenarios and 21 attendance groups. Earlier hosted mobile exports and the previously unwired workflow passed together. |
| [#479](https://github.com/Opesware-Technologies/medicuria/pull/479) | [c56cfaa1](https://github.com/Opesware-Technologies/medicuria/pull/479/checks) | 21/36 passed, 15 pending | The P07 longitudinal domain job passed at `99ba4024` and again on the updated branch. Later restricted database checks exposed a shared test bootstrap issue. Require the reruns on the new head and then site roster credential and shift withdrawal tests. |
| [#483](https://github.com/Opesware-Technologies/medicuria/pull/483) | [dd01ce2a](https://github.com/Opesware-Technologies/medicuria/pull/483/checks) | 27/30 passed, 1 failed, 2 pending | The earlier M13 restart/idempotency evidence remains available. Recheck accessibility and shared clinical and browser checks before integration. |
| [#485](https://github.com/Opesware-Technologies/medicuria/pull/485) | [10e41c8f](https://github.com/Opesware-Technologies/medicuria/pull/485/checks) | 14/15 passed, 1 pending | The earlier real PostgreSQL ingestion and cursor tests remain available. Complete the pending shared checks on this head. |
| [#486](https://github.com/Opesware-Technologies/medicuria/pull/486) | [9c024d4d](https://github.com/Opesware-Technologies/medicuria/pull/486/checks) | 26/27 passed, 1 failed | The M32-specific privacy browser exercise passed. The shared accessibility run requires the runner correction in #498. Track the post-read-denial draft gap separately. |
| [#488](https://github.com/Opesware-Technologies/medicuria/pull/488) | [1d704b6a](https://github.com/Opesware-Technologies/medicuria/pull/488/checks) | 21/22 passed, 1 pending | The worker and gated service startup fixes still need the final hosted result and integration. #495 supplies the shared JVM trust-input change. |
| [#496](https://github.com/Opesware-Technologies/medicuria/pull/496) | [12435433](https://github.com/Opesware-Technologies/medicuria/pull/496/checks) | 0/17 passed, 17 pending | The synthetic stack formerly applied specialty and insurance reader grants against the wrong database. The initializer change maps each to its owner. Verify a full clean boot plus dependent browser paths on the corrected head. |
| [#498](https://github.com/Opesware-Technologies/medicuria/pull/498) | [bd157125](https://github.com/Opesware-Technologies/medicuria/pull/498/checks) | 15/16 passed, 1 pending | Six Playwright 1.56.1 jobs are moved to Ubuntu 24.04 after the newer hosted image refused that installer. Require the actual accessibility and browser runs at the final head. |

For M10, consult the P07 run alongside the distinct restricted PostgreSQL integration jobs. For M24, the hosted attendance and mobile suites, including both Android exports, completed on `a36b1a10` before the workforce-home discovery repair. [P07 at the implementation head](https://github.com/Opesware-Technologies/medicuria/actions/runs/46285866531) · [M24 mobile](https://github.com/Opesware-Technologies/medicuria/actions/runs/46289338214) · [M24 unwired contract and browser tests](https://github.com/Opesware-Technologies/medicuria/actions/runs/46289338348)

**Verified implementation evidence and remaining site work**

| Candidate | What the evidence establishes | What must still happen |
| --- | --- | --- |
| M24 gate attendance, #478 at `33297e10` | After correcting the synthetic certificate chain, the hosted Java 25 and PostgreSQL 18.6 suite ran 53 tests with zero failures, errors or skips. Six strict TLS cases passed, including a staff poster scan and an enrolled attendant scan. The earlier desktop demonstration used synthetic staff and a test camera. [Hosted gate and database job](https://github.com/Opesware-Technologies/medicuria/actions/runs/46285743934/job/141417859113) | Verify the witness network boundary, printed badge, physical camera and managed handset at the hospital. An open gate visit records the most recent scan. Wi-Fi loss cannot establish a physical exit. |
| Offline installation media, #490 at `78e87d8e` | The assembler includes only the supplied versioned packages and verifies manifest hashes at staging and import. A locally signed synthetic candidate at implementation head `4b28b75a` reimported 282 files. The portable Linux and Windows CLI builds passed on the subsequent review head. [Packaging evidence](https://github.com/Opesware-Technologies/medicuria/pull/490) | Supply the site's approved OS packages, trusted release signer and complete dependencies, then perform a witnessed installation on an isolated air-gapped host. |
| M40 encrypted recovery, #491 at `23b8980a` | The operator assigns run-specific Docker labels, limits Docker subprocess time, writes the run state before starting and verifies cleanup through a second inventory. A hosted encrypted PostgreSQL 18.6 restore at this head passed 26 tests, restored 50,000 synthetic rows, excluded the post-target commit and refused missing WAL. The measured 6.421 seconds was the time from restore start to verification in that fixture. [Hosted job](https://github.com/Opesware-Technologies/medicuria/actions/runs/46286673391/job/141420768386) · [Receipt artifact](https://github.com/Opesware-Technologies/medicuria/actions/runs/46286673391/artifacts/15319464326) | The desktop's earlier unlabelled fixture still needs independent cleanup verification. Measure RPO and RTO using hospital keys, off-site retention, full application recovery and controlled reopening. |
| Identity database commissioning, #492 at `ed8a3176` | All 11 independent native Windows and hosted Linux TLS database cases passed. They checked four restricted paths, role isolation, table and column grants, FORCE RLS, common database, hostname and primary status. The prior version accepted four aliases pointing at the same physical standby. All four now refuse that standby without writing or reading staff records. [Hosted PostgreSQL 18.6 evidence](https://github.com/Opesware-Technologies/medicuria/actions/runs/46286615316/job/141420583217) | A site DBA must attest the actual deployment logins, migration order, primary and trust anchor. Run the preflight on those aliases, then test normal workforce login, an authorized shift and prompt denial after revocation. |
| M34 audit commissioning, #493 at `b0ed870c` | The CLI compares the independently approved source-by-scope inventory, active readers, source registry and observed streams. The local Java relay and PostgreSQL 18.6 exercise covered five cases, including an empty scoped source, an omitted reader, a lost grant and a restart. The portable CLI jobs passed on Linux and Windows. [Operator procedure and recorded results](https://github.com/Opesware-Technologies/medicuria/pull/493) | A historical stream can remain present after its reader loses access. The status output explicitly reports poll freshness as unverified. M34 must persist per-source successful and failed polls, including empty reads. Site operations must define the observation window and demonstrate loss and restoration of a grant. |
| Shared CI baseline, #494 at `8cdc699c` | The repair addresses browser installation, coverage of top-level tests, version annotations for pinned actions, navigation assertions and a readiness race in the disposable PostgreSQL physical recovery helper. The staff browser test also loads its dependencies from the actual checkout. A final TCP loopback listener distinguishes the database service from the official image's temporary Unix-socket initialization server. [CI baseline repair](https://github.com/Opesware-Technologies/medicuria/pull/494) | The baseline merged with 21 successful checks. Rerun the relevant jobs against the eventual release SHA and review combined changes. Keep historic failures with their original attempts. |

**Shared application startup.** At the original audit base the chart expanded the truststore password into a JVM options string. Whitespace split it into multiple arguments. This affected 15 standard Spring deployments (12 default and three optional) and a separate clinical classpath launcher. The merged shared chart repair derives a quoted JVM argument file through the existing ExternalSecret. A hosted Linux test checked 16 workload configurations, six round trips through the real template and Java 25, and three invalid-secret refusals. Hospital operators must test the installed secret controller and restart the workloads after trust rotation. [Merged chart repair, #495](https://github.com/Opesware-Technologies/medicuria/pull/495) · [Hosted ESO and JVM check](https://github.com/Opesware-Technologies/medicuria/actions/runs/46287631715/job/141423783006)

### Earlier local and chart rehearsals

The deployment chart was also checked with CI-pinned Helm 3.19.0, kubeconform 0.7.0 and Kubernetes 1.31.0 schemas. Lint passed. Chart policy found 90 manifests, 14 deployments and 16 network policies. Schema validation reported 74 valid, 0 invalid, 0 errors and 16 skipped. All four deliberately invalid configurations refused to render. This exercise used the repository's render fixture and made no cluster changes. [Reproduction workflow](../../../.github/workflows/production-deployment-chart.yml)

The production database job previously committed application DDL before recording its checksum. On a private PostgreSQL 18.6 instance the repaired runner applied 234 files across all 20 service databases and reapplied zero on replay. A forced receipt failure rolled back the DDL, and two concurrently waiting jobs both completed on an empty database. Unsafe runtime ownership and changed checksums were refused. This count uses main's existing SQL files at the PR base. [Migration repair and reproducible test, #487](https://github.com/Opesware-Technologies/medicuria/pull/487)

A local rehearsal integrated eleven PR heads (#477 through #487) with main at `9b136449` into Git tree `ff744def37be9ead993b136ff8d557d74de5cd7c`. There were no content conflicts. With the attendance, pharmacy and analytics migrations included, PostgreSQL 18.6 applied **237 files across 20 databases**, then reapplied zero. All nine acceptance commands, the migration uniqueness check, 11 route tests, 11 register tests, 33 Python domain-contract cases and 115 frontend tests passed. Ten M32 browser groups, six attendance gate checks and six Helm checks also passed. The synthetic test environment used no published database ports. The rehearsal did not update main or authorize a hospital release. [Exact PR heads, commands and per-database counts](PLATFORM_PRODUCTION_REHEARSAL_2026-11-29.json) · [Migration test](https://github.com/Opesware-Technologies/medicuria/blob/0702927c73897ed51a1af3122c483de15a5449ae/deploy/production/tests/sedm_migrator_pg18.py)

Two disabled-by-default service images and both relay workers previously expected demo-only environment files. The production startup repair ran the actual insurance and specialty images through four Spring starts, with clinical gates closed. Both real worker processes booted and persisted scoped progress in PostgreSQL 18.6. Seven missing-credential tests refused startup. Hook and status probes were exercised locally. A separate test on the real audit-relay image reproduced a false healthy result. With one selected source missing, the worker recorded zero streams and its status probe returned success. M34 and site operations must compare the commissioned source list and scopes with successful polls, distinguishing quiet sources from missing or unavailable sources. Verify recovery and restart before enabling the audit relay. [Worker and service startup repair, #488](https://github.com/Opesware-Technologies/medicuria/pull/488)

With both workers enabled in the review fixture, Helm emitted 100 resources. Kubernetes schema validation accepted 82 built-in resources and skipped 18 custom resources. A separate upstream schema check validated all **18/18 ExternalSecret specifications** against External Secrets Operator v1.0.0, with malformed and misspelled fields rejected. The same check passed for all 16 default chart ExternalSecrets. The hospital's Kubernetes, secret store, installed CRDs and secret rotation still need site verification. [Upstream schema at the tested commit](https://github.com/external-secrets/external-secrets/blob/8dc6e633e86118257215177c10d09a91ef264589/config/crds/bases/external-secrets.io_externalsecrets.yaml)

The 20 chart-managed databases exclude the separately commissioned identity database. The identity directory contains 13 SQL files. One of them, `operations_workforce_grants_sync_authority_v1.sql`, targets **operations** after its V002 migration. The DBA must identify the destination database for each file, approve the ordering and checksums, and attest the verified TLS hostname and restricted-role results. A generic database preflight does not prove a workforce grant exists. Production identity startup checks separate replay, session and audit credentials, then role policies and the issuer. Witness a normal scoped sign-in, an on-shift roster read, rejection after revocation and denial for another facility or hospital cell. Fifteen local identity contract tests passed. [Site inputs](../../../deploy/production/REQUIRED_INPUTS.md) · [Identity TLS and PostgreSQL test](../../../.github/workflows/p03-real-pg-tls.yml) · [Grant feed, #257](https://github.com/Opesware-Technologies/medicuria/pull/257)

The M10 chart repair projects a short-lived per-facility roster credential and corrects the HR workload port to 8103. The engineering configuration uses the existing HR origin, issuer and audience. The Java consumer used the rendered settings in isolation. A credential placed under a different facility was denied. Production still needs the site's scoped service principal, credential withdrawal drill and on-shift handover. [Nursing deployment repair, #489](https://github.com/Opesware-Technologies/medicuria/pull/489)

The physical PostgreSQL backup and WAL recovery test restored the base and pre-target synthetic commits, excluded the post-target commit and paused at the requested recovery point. The original pre-transfer desktop attempt at the encrypted drill failed to finish when Docker Desktop returned HTTP 500. The separate hosted restore result appears above. Final cleanup of that temporary fixture could not be verified while the engine was down. Neither a site recovery duration nor a site data-loss window was established. The hospital still needs its own measured objectives, encrypted backup validation, witnessed restore and controlled reopening. [Physical PITR exercise](../../../tools/m40_disposable_postgres18_pitr.sh)

On the eleven-PR rehearsal tree, the deployment manager passed all 20 UI and API-contract tests, built its management UI and produced the Windows and static Linux amd64 CLIs with Go 1.27.4. An isolated synthetic signer packaged 283 payload files into Zstandard archive SHA-256 `b7188681ba2dd3cc7df899a481f02b004e81d32feb9e433c6839e2bbd624abe5`. Import verified the detached signature, public sidecars and every restored payload hash. The synthetic private key was excluded. The temporary archive exercised engineering packaging. The facility still needs its own approved signer and complete offline installation bundle. [Candidate signing and import exercise](../../../tools/deployment-manager/packaging/signed_candidate_smoke.py)

The earlier local chart integration rehearsal combined **the 13 PRs then open (#477–#489)**. After resolving an overlap in the deployment guide at its source, every head combined automatically with main. The resulting tree `bd879bc028aad6629a42c1a3a02cf7dc37f9481b` passed 31 chart, migration and acceptance checks. The two-facility profile rendered 108 resources. All 87 built-in resources passed Kubernetes schema validation, and all 21 ExternalSecrets passed the separate upstream schema check. The nursing reader also passed a host Java 25 test at the exact chart head. The Windows harness used a private directory and a loopback TLS port. An exact-head Docker repeat timed out while Docker Desktop was unavailable. [All 13 heads and check results](PLATFORM_PRODUCTION_CHART_REHEARSAL_2026-11-29.json) · [Nursing consumer test evidence](https://github.com/Opesware-Technologies/medicuria/pull/489#issuecomment-7258108383)

On the same eleven-PR source tree, 59 billing and blood-bank tests passed with zero failures, errors or skips. There were 48 billing cases and 11 blood-bank cases. The completed run used Java 25, a new loopback-only native PostgreSQL 18.6 instance, all 56 operations SQL files and a restricted application role. The earlier Docker attempt timed out after one completed case and was excluded from the total. These tests cover native payment, dispute, refund, print and ledger paths plus synthetic blood-bank workflows. Facility crossmatch, bedside identification, real payment-provider reconciliation and the triage billing handoff still require evidence. [Suite counts and environment](PLATFORM_PRODUCTION_CHART_REHEARSAL_2026-11-29.json)

## Release priorities and owners

1. **Clinical safety and patient identity.** The clinical and operations owners should address observation provenance, allergy withdrawals, medication authorities, nurse shift ambiguity, lab panel completeness, blood identity evidence and accountable critical-result escalation. Start with the bounded nursing correction. Require a recorded positive workflow and a safe refusal or recovery for each repair.
2. **Finish the internal handoffs.** Engineering can connect the native formulation and tariff tables, nursing roster and imaging appointment service while facility IT supplies PACS, crossmatch and device contracts. Preserve emergency intake during billing outages.
3. **Prove isolation and reliability.** Security, data and SRE owners should run the controls and drills below in a disposable, topology-matched cell, publish artifacts at the intended release SHA and resolve unexplained failures.
4. **Review the complete specification and commission the site.** Each module owner should attach requirement-level evidence and address residual findings. Independent clinical, privacy, security, operational and hospital approvers decide what can be enabled. The [Issue 71 clarification](https://github.com/Opesware-Technologies/medicuria/issues/71#issuecomment-6755539810) authorizes development across all 40 modules. It confers no authority to treat patients.

## Module findings and workflow inventory

For every screen below, the acceptance matrix still requires a witnessed action and outcome. For writes, prove the durable scoped record, audit event, reload and retry. For reads and outputs, verify authorized selection, scope, freshness and disclosure. For both, cover consent or revocation where applicable, wrong scope, stale responses, accessible EN/FR feedback and an outage. The module owner in the matrix owns verification. Codex has been reassigned the five selected workflow fixes. Shared authentication and contracts remain coordinated with their owners.

### M01 Patient registration and master identity, identifiers, merge lineage

**Finding.** Registration blocks reversal through its HTTP handler. The request and decision methods already exist in persistence. [PatientRegistryHttpHandler.java](../../../services/clinical-core/src/main/java/org/medicuria/registration/PatientRegistryHttpHandler.java) · [PatientIdentityJdbc.java](../../../services/clinical-core/src/main/java/org/medicuria/registration/PatientIdentityJdbc.java)

**Closure.** Agree the reversal and reattribution policy, expose the reviewed two-person path and demonstrate lineage, denial and replay.

**Workflow.** Search before registration. Possible matches require comparison. Provisional identities remain visibly provisional. Merge requires independent review and must preserve both histories.  **Lifecycle.** provisional → identified → merged. Reversible reviewed merge. IDs never reassigned.  [47 tracked requirements](../../../registers/acceptance/modules/M01.json) · [Source specification](../../../registers/acceptance/specifications/M01.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M01-S01 · Patient search | Open selected patient |
| M01-S02 · New patient registration | Register patient |
| M01-S03 · Patient identity profile | Request demographic correction |
| M01-S04 · Demographic correction | Submit correction |
| M01-S05 · Duplicate identity review | Propose merge |
| M01-S06 · Merge approval and lineage | Approve reviewed merge |

### M02 Appointments and resource scheduling

**Finding.** The scheduling store refuses a reschedule involving multiple booked resources. Reminder, override and proxy authorities also need configuration. [SchedulingStore.java](../../../services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStore.java) · [SchedulingPorts.java](../../../services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingPorts.java)

The current ownership register assigns this workflow to Original Claude. The existing production-extension test explicitly expects a multi-resource reschedule to refuse. Closure needs the scheduling owner or an explicit reassignment covering booking logic, hold history and its database migration. [Current scheduling regression](../../../services/scheduling-core/src/test/java/org/medicuria/scheduling/SchedulingProductionExtensionsIntegrationTest.java)

**Closure.** Move all resources in one transaction. Prove a contested resource leaves every original reservation intact, then verify reminder and proxy decisions with their authorities.

**Workflow.** Search availability, book, confirm, arrive and fulfil. Conflicting reservations return alternatives. Cancellation and no-show retain reasons.  **Lifecycle.** requested → confirmed → arrived → fulfilled. Cancellation/no-show branches. No conflicting reservation.  [42 tracked requirements](../../../registers/acceptance/modules/M02.json) · [Source specification](../../../registers/acceptance/specifications/M02.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M02-S01 · Appointment calendar | Select available slot |
| M02-S02 · Appointment booking | Book appointment |
| M02-S03 · Appointment detail | Confirm arrival |
| M02-S04 · Waitlist and rescheduling | Offer replacement slot |
| M02-S05 · Resource availability | Publish availability |

### M03 Triage, emergency intake and queues

**Finding.** Emergency intake exists. Routine triage lacks the verified consultation settlement handoff. A payer allocation can reduce patient due before settlement. The specialty and universal questions are awaiting approved content and translations. [M03_OHN60_INTAKE_2026-11-29.md](../mega600/M03_OHN60_INTAKE_2026-11-29.md) · [BillingService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/billing/BillingService.java)

The review packet contains 286 specialty questions and eight universal prompts. Clinical content and translations still need approval, version-pinned responses and reassessment traceability.

**Closure.** Bind patient, encounter, facility, tariff, invoice and revision to native M19. Exercise settled, disputed, voided and refunded records. With billing down, demonstrate emergency first-look through receipt by the clinician.

**Workflow.** Identify patient or create provisional identity, assess, assign approved priority, hand over. Reassessment and overdue escalation remain explicit.  **Lifecycle.** waiting → assessed → prioritized → assigned → handed-over. Reassessment/escalation. Priority rules clinically approved.  [41 tracked requirements](../../../registers/acceptance/modules/M03.json) · [Source specification](../../../registers/acceptance/specifications/M03.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M03-S01 · Triage queue | Start assessment |
| M03-S02 · Emergency intake | Open emergency encounter |
| M03-S03 · Triage assessment | Submit triage assessment |
| M03-S04 · Triage reassessment | Record reassessment |
| M03-S05 · Queue assignment and handover | Assign and request handover |

### M04 Encounters, admission, transfers, discharge and beds

**Finding.** The bed projection dispatcher is optional in production composition. A previous desktop encounter search encountered denials or invalid-query responses. Current patient filtering exists. [BedProjectionOutbox.java](../../../services/clinical-core/src/main/java/org/medicuria/facility/BedProjectionOutbox.java) · [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java)

The earlier desktop report distinguished an invalid filtered request, denied broader access and a missing detail response. Repeat with a valid care relationship at this exact build before classifying any as active defects.

**Closure.** Replay an authorized scoped search. Then book, admit, transfer and discharge against restricted PostgreSQL, restart the dispatcher and reconcile occupancy and the receiving ward view.

**Workflow.** Create encounter, admit or assign, transfer with receiving acknowledgement, discharge plan then authorized discharge. Never imply bed assignment on a failed reservation.  **Lifecycle.** planned → active → discharge-planned → discharged. Transfer subworkflow. At most one active occupant per bed.  [50 tracked requirements](../../../registers/acceptance/modules/M04.json) · [Source specification](../../../registers/acceptance/specifications/M04.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M04-S01 · Encounter worklist | Open encounter |
| M04-S02 · Encounter overview | Open clinical workspace |
| M04-S03 · Admission assessment | Request admission |
| M04-S04 · Bed board | Reserve eligible bed |
| M04-S05 · Transfer coordination | Confirm accepted transfer |
| M04-S06 · Discharge planning | Submit discharge plan |
| M04-S07 · Discharge authorization | Authorize discharge |

### M05 Clinical notes, diagnoses and encounter documentation

**Finding.** Signing authorization is checked before the separate note command transaction. The register lacks evidence for revocation during signing and a reviewed site signing configuration. [LongitudinalAuthenticatedGateway.java](../../../services/clinical-core/src/main/java/org/medicuria/longitudinal/LongitudinalAuthenticatedGateway.java) · [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java)

**Closure.** Bind the signing decision and note revision at finalization. Witness concurrent revocation, signature, amendment and access to the immutable original.

**Workflow.** Draft and review before signing. Signatures preserve original content. Corrections use linked amendments, never silent overwrite.  **Lifecycle.** draft → signed → amended. Entered-in-error branch. Signed content preserved.  [42 tracked requirements](../../../registers/acceptance/modules/M05.json) · [Source specification](../../../registers/acceptance/specifications/M05.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M05-S01 · Clinical workspace | Start clinical note |
| M05-S02 · Note editor | Save draft |
| M05-S03 · Diagnosis and problem list | Add diagnosis |
| M05-S04 · Note signing review | Sign note |
| M05-S05 · Signed note and amendments | Create linked amendment |

### M06 Observations, vitals and longitudinal clinical measurements

**Finding.** Production composition supplies absent terminology and device registries. A populated device reference alone does not establish enrollment. The critical-observation escalation adapter also refuses. [ObservationAdmissionGuard.java](../../../services/clinical-core/src/main/java/org/medicuria/observation/ObservationAdmissionGuard.java) · [ObservationActions.java](../../../services/clinical-core/src/main/java/org/medicuria/longitudinal/ObservationActions.java) · [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java)

**Closure.** Enforce current device and governed-unit validation on device-attributed inputs. Preserve manual observations. Verify corrected results and one durable M37 alert with acknowledgement across a shift change.

**Workflow.** Capture measurement and provenance, verify, then publish. Suspect device values need review. Corrections retain original values.  **Lifecycle.** captured → verified → corrected. Invalidated branch. Units/time/source retained.  [41 tracked requirements](../../../registers/acceptance/modules/M06.json) · [Source specification](../../../registers/acceptance/specifications/M06.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M06-S01 · Observation capture | Record observation |
| M06-S02 · Observation verification queue | Review measurement |
| M06-S03 · Observation verification | Verify observation |
| M06-S04 · Longitudinal measurements | Inspect selected measurement |
| M06-S05 · Observation correction | Submit correction |

### M07 Allergies, intolerances and reconciliation

**Finding.** The allergy feed omits withdrawal or UNKNOWN. A previous nutrition snapshot may survive until its freshness limit. [AllergyFeedProjection.java](../../../services/clinical-core/src/main/java/org/medicuria/allergy/AllergyFeedProjection.java) · [OrderService.java](../../../services/nutrition-core/src/main/java/org/medicuria/nutrition/OrderService.java)

**Closure.** Publish versioned withdrawals. Verify meals awaiting dispatch enter the approved hold and a delayed earlier revision cannot undo it.

**Workflow.** Distinguish not assessed, patient reports none, and known allergies. Review each entry and source. Reconcile through authoritative commands.  **Lifecycle.** unassessed → assessed. Item statuses independently tracked. No unknown-to-negative inference.  [42 tracked requirements](../../../registers/acceptance/modules/M07.json) · [Source specification](../../../registers/acceptance/specifications/M07.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M07-S01 · Allergy summary | Start reconciliation |
| M07-S02 · Allergy entry | Record allergy |
| M07-S03 · Allergy reconciliation | Confirm reconciliation |
| M07-S04 · Allergy detail and history | Request status correction |
| M07-S05 · Allergy status correction | Submit correction |

### M08 Medication prescribing and reconciliation

**Finding.** The deployed prescriber constructs refusing formulary and rule providers. M30 already owns native formulary content and its generic evaluator is advisory. [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java) · [FormularyService.java](../../../services/clinical-content-core/src/main/java/org/medicuria/content/FormularyService.java) · [PackageService.java](../../../services/clinical-content-core/src/main/java/org/medicuria/content/PackageService.java)

**Closure.** Connect the native governed package and pinned medication codes to the order decision. Test approval, withdrawal, concurrent allergy change and a signed order reaching pharmacy. Clinical owners review content and golden cases.

**Workflow.** Reconcile history, draft order, evaluate current safety inputs, review and authorize. Hold/cancel and reassessment are explicit branches.  **Lifecycle.** draft → authorized → held/completed/discontinued. Cancellation separate from fulfilment.  [51 tracked requirements](../../../registers/acceptance/modules/M08.json) · [Source specification](../../../registers/acceptance/specifications/M08.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M08-S01 · Medication worklist | Open medication order |
| M08-S02 · Medication reconciliation | Confirm reconciliation |
| M08-S03 · Prescription editor | Request safety assessment |
| M08-S04 · Medication safety review | Authorize reviewed order |
| M08-S05 · Medication order detail | Request order change |
| M08-S06 · Medication hold and cancellation | Submit hold or cancellation |
| M08-S07 · Medication reassessment queue | Reassess affected order |

### M09 Medication administration and dose records

**Finding.** Medication administration runs with an orders-only adapter. The production bedside identity and governed interpretation inputs remain open. [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java) · [MedicationDoseOrderAdapter.java](../../../services/clinical-core/src/main/java/org/medicuria/doseadministration/MedicationDoseOrderAdapter.java)

**Closure.** Wire the existing M36 and M30 contracts. Verify a single administration from signed order to authenticated bedside confirmation, including wrong identity, revoked order, delayed reply and downtime reconciliation.

**Workflow.** Select due dose, identify patient and medication, complete required checks, administer and document. Omitted/refused/held are distinct outcomes.  **Lifecycle.** due → checked → administered. Omitted/refused/held branches. One effect per dose ID.  [44 tracked requirements](../../../registers/acceptance/modules/M09.json) · [Source specification](../../../registers/acceptance/specifications/M09.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M09-S01 · Medication administration record | Open due dose |
| M09-S02 · Bedside dose verification | Confirm required checks |
| M09-S03 · Administration recording | Record administration |
| M09-S04 · Omitted refused or held dose | Record non-administration |
| M09-S05 · Administration correction | Submit linked correction |

### M10 Nursing care plans, inpatient tasks and handovers

**Finding.** The production nurse service uses an unavailable shift provider. The feed parser selects the first covering shift, so overlapping assignments can change the answer when input order changes. [ShiftAuthority.java](../../../services/clinical-core/src/main/java/org/medicuria/nursing/ShiftAuthority.java) · [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java) · [NursingFoundationTest.java](../../../services/clinical-core/src/it/java/org/medicuria/nursing/NursingFoundationTest.java)

The review branch connects nursing to the scoped HTTPS M24 roster reader and refuses ambiguous or superseded assignments. A real two-service test persisted the exact published shift on handover and succeeded after an authorized replacement. At `4e27fe0273bfdf8471ca2f9344f059df6acf8870`, 30 Java, 19 Python and 5 Node tests passed. GitHub recorded zero hosted test steps because of its Actions budget. [PR 479](https://github.com/Opesware-Technologies/medicuria/pull/479) · [Hosted run](https://github.com/Opesware-Technologies/medicuria/actions/runs/46275902638)

**Closure.** Provision and test the real site HR origin, scoped rotating credentials, revocation and the witnessed browser handover. Confirm adjacent shift boundaries and the outage workflow on the candidate.

**Workflow.** Assess, plan, assign, perform and review. Handover is complete only after receiver acknowledgement.  **Lifecycle.** planned → assigned → performed → reviewed. Handover acknowledged. Overdue work visible.  [41 tracked requirements](../../../registers/acceptance/modules/M10.json) · [Source specification](../../../registers/acceptance/specifications/M10.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M10-S01 · Ward nursing worklist | Open care plan |
| M10-S02 · Nursing care plan | Publish care plan |
| M10-S03 · Nursing task execution | Record task outcome |
| M10-S04 · Shift handover | Submit handover |
| M10-S05 · Care plan review | Approve revised plan |

### M11 Laboratory, specimens and result verification

**Finding.** Laboratory verification counts distinct test codes and cannot establish that all required panel analytes are present. Durable critical events exist. Receipt and independent read-back through M37 need integrated evidence. [LabOrderService.java](../../../services/clinical-core/src/main/java/org/medicuria/laboratory/LabOrderService.java) · [LabCriticalService.java](../../../services/clinical-core/src/main/java/org/medicuria/laboratory/LabCriticalService.java)

Qualify critical-result delivery and distinguish a provider receipt from a human read-back. Route an unacknowledged result to named clinical responsibility across a change of shift.

**Closure.** Bind panels to a governed analyte version. Withhold finalization for incomplete panels. Verify corrected results, delayed delivery and escalation to an eligible human after shift change.

**Workflow.** Order, accept, collect, receive, process, verify and release. Rejected specimens require explicit recollection. Critical results require acknowledgement tracking.  **Lifecycle.** requested → accepted → collected → received → processed → verified. Reject/recollect/amend branches.  [57 tracked requirements](../../../registers/acceptance/modules/M11.json) · [Source specification](../../../registers/acceptance/specifications/M11.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M11-S01 · Laboratory orders | Open laboratory request |
| M11-S02 · Laboratory request | Submit laboratory request |
| M11-S03 · Specimen collection | Confirm collection and print label |
| M11-S04 · Specimen receipt and rejection | Record receipt decision |
| M11-S05 · Laboratory bench worklist | Open result entry |
| M11-S06 · Result entry | Submit for verification |
| M11-S07 · Result verification and release | Verify and release report |
| M11-S08 · Critical result acknowledgement | Record clinical acknowledgement |
| M11-S09 · Laboratory report and amendment | Create report amendment |

### M12 Imaging, radiology workflow and PACS references

**Finding.** Both the native appointment reader and PACS study reader refuse in production composition. A viewer outage and an absent study need distinct user-visible outcomes. [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java) · [ImagingPorts.java](../../../services/clinical-core/src/main/java/org/medicuria/imaging/ImagingPorts.java)

**Closure.** Bind M02 internally. Qualify PACS accession and study identity against the facility contract, then test cancellation, wrong patient/study, signed report, amendment and viewer outage.

**Workflow.** Request and schedule, perform identity/procedure checks, acquire, report and verify. Viewer failures do not imply missing studies.  **Lifecycle.** requested → scheduled → acquired → reported → verified. Amendment and cancellation history.  [49 tracked requirements](../../../registers/acceptance/modules/M12.json) · [Source specification](../../../registers/acceptance/specifications/M12.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M12-S01 · Imaging requests | Open imaging request |
| M12-S02 · Imaging request and screening | Submit imaging request |
| M12-S03 · Imaging schedule | Book examination |
| M12-S04 · Acquisition worklist | Confirm acquisition outcome |
| M12-S05 · Study viewer launch | Open authorized PACS viewer |
| M12-S06 · Radiology report editor | Submit report for verification |
| M12-S07 · Radiology verification and amendment | Verify report |

### M13 Pharmacy dispensing and medication inventory

**Finding.** The real M08 release adapter exists. In the stop-exception path the local resolution can precede a failed remote confirmation. Durable automatic recovery of that handoff was not established. [ExceptionService.java](../../../services/pharmacy-core/src/main/java/org/medicuria/pharmacy/ExceptionService.java) · [DispenseService.java](../../../services/pharmacy-core/src/main/java/org/medicuria/pharmacy/DispenseService.java) · [ReleaseAuthorityRealM08PgIntegrationTest.java](../../../services/pharmacy-core/src/test/java/org/medicuria/pharmacy/ReleaseAuthorityRealM08PgIntegrationTest.java)

The review branch persists pending confirmation, retains the original resolver on retry, and reconciles a lost receipt across a real two-service restart. [PR 483](https://github.com/Opesware-Technologies/medicuria/pull/483)

**Closure.** Qualify pending confirmation and the scoped recovery invocation at the site. Prove that stock and physical dispensing are recorded once when M08 is unavailable at confirmation.

**Workflow.** Reserve stock, request clinical release, prepare, consume valid ticket then hand over. Unknown consume response blocks repeat and enters reconciliation.  **Lifecycle.** reserve → authorize release → prepare → hand over → reconcile. Batch/expiry and quantity traceable.  [50 tracked requirements](../../../registers/acceptance/modules/M13.json) · [Source specification](../../../registers/acceptance/specifications/M13.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M13-S01 · Dispensing queue | Open dispensing workbench |
| M13-S02 · Dispensing workbench | Reserve selected stock |
| M13-S03 · Clinical release review | Consume release authorization |
| M13-S04 · Dispensing handover | Confirm physical handover |
| M13-S05 · Dispensing exceptions | Submit reconciled outcome |
| M13-S06 · Medication stock and expiry | Open batch record |
| M13-S07 · Medication receipt return and adjustment | Submit stock movement |

### M14 Surgery, theatre, anesthesia and recovery

**Finding.** Surgical readiness consumes external consent proof. The PostgreSQL test seeds that proof. The post-operative handover accepts a named recipient and an optional identifier. [M14Service.java](../../../services/operations-core/src/main/java/org/medicuria/operations/M14Service.java) · [M14SurgeryPgTest.java](../../../services/operations-core/src/test/java/org/medicuria/operations/M14SurgeryPgTest.java)

**Closure.** Integrate scoped M32 consent and revocation. Witness authorized pre-op exception, surgery close and accountable post-op handover with the receiving team.

**Workflow.** Book, assess, verify consent and checklist, perform, recover and hand over. Emergency exceptions require approved recording paths.  **Lifecycle.** proposed → booked → pre-op verified → in-procedure → recovery → completed. Checklists and consent gates.  [45 tracked requirements](../../../registers/acceptance/modules/M14.json) · [Source specification](../../../registers/acceptance/specifications/M14.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M14-S01 · Theatre schedule | Open theatre case |
| M14-S02 · Surgical booking | Submit booking |
| M14-S03 · Preoperative readiness | Confirm readiness review |
| M14-S04 · Anesthesia assessment and record | Record anesthesia entry |
| M14-S05 · Intraoperative record | Record operative outcome |
| M14-S06 · Recovery and handover | Complete recovery handover |

### M15 Blood bank and transfusion

**Finding.** Blood bank rechecks patient/unit crossmatch and bedside evidence. The site laboratory’s revocation feed, independent bedside identity and reliable notification of a reaction lack witnessed integration. [BloodStore.java](../../../services/operations-core/src/main/java/org/medicuria/operations/blood/BloodStore.java)

**Closure.** Qualify the lab and device contracts, revocation before issue, patient/unit mismatch, independent bedside checks, a reaction and acknowledgement over a relay outage. Obtain approved policies and signed transfusion record.

**Workflow.** Register unit, screen, inventory, crossmatch, reserve and issue. Bedside identity and unit checks precede administration. Reactions trigger escalation.  **Lifecycle.** collected/received → screened → available → reserved → issued → administered/returned/discarded. Patient/unit traceability.  [45 tracked requirements](../../../registers/acceptance/modules/M15.json) · [Source specification](../../../registers/acceptance/specifications/M15.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M15-S01 · Blood unit inventory | Open blood unit |
| M15-S02 · Blood unit intake and screening | Submit screening review |
| M15-S03 · Compatibility and reservation | Reserve compatible unit |
| M15-S04 · Blood unit issue and return | Record unit movement |
| M15-S05 · Bedside transfusion verification | Confirm transfusion checks |
| M15-S06 · Transfusion monitoring and reaction | Record transfusion outcome |

### M16 Referrals and care transitions

**Finding.** Referral state transitions consume scoped proofs. Existing integration tests seed them. M32 disclosure checks depend on deployment configuration and P09 issuance still needs evidence. [ReferralStore.java](../../../services/referrals-core/src/main/java/org/medicuria/referrals/ReferralStore.java) · [ReferralApplication.java](../../../services/referrals-core/src/main/java/org/medicuria/referrals/ReferralApplication.java)

The deployment privacy guard is opt-in. Verify the applicable decision in the running service alongside the existing local proof. The print preview alone does not issue or sign P09.

**Closure.** Use real issuers across two facilities. Revoke before handover, recover after loss of response, and demonstrate one ownership transfer plus a governed referral letter.

**Workflow.** Prepare referral, seek acceptance, hand over and track attendance. Rejection returns ownership to referring team.  **Lifecycle.** initiated → accepted/rejected → transferred → attended → closed. Explicit receiving owner.  [42 tracked requirements](../../../registers/acceptance/modules/M16.json) · [Source specification](../../../registers/acceptance/specifications/M16.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M16-S01 · Referral worklist | Open referral |
| M16-S02 · Referral preparation | Send authorized referral |
| M16-S03 · Referral acceptance review | Record receiving decision |
| M16-S04 · Transition handover | Confirm handover |
| M16-S05 · Referral follow-up and closure | Close reviewed referral |

### M17 Specialty clinical packages

**Finding.** Specialty practice needs approved pathways and forms across 24 specialty screens in eight packages and four common screens. The order link stores an external reference without proving the owner’s order belongs to the episode. [SpecialtyStore.java](../../../services/specialty-core/src/main/java/org/medicuria/specialty/SpecialtyStore.java)

**Closure.** Verify approved packages, revisions and patient/episode correlation with the owning orders service. Exercise the 24 package-screen actions including retired packages and correction.

**Workflow.** Use specialty workspace to enrol, assess, document treatment and review. Shared orders remain owned by prescribing, laboratory and imaging modules.  **Lifecycle.** registered → assessed → treatment/follow-up → closed. Specialty-specific protocols and records.  [109 tracked requirements](../../../registers/acceptance/modules/M17.json) · [Source specification](../../../registers/acceptance/specifications/M17.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M17-S01 · Specialty service worklist | Open specialty episode |
| M17-S02 · Specialty episode enrolment | Enrol patient |
| M17-S03 · Specialty longitudinal overview | Open specialty assessment |
| M17-S04 · Specialty outcome and closure | Close specialty episode |
| M17-P01-S01 · Obstetrics and gynecology assessment | Save specialty assessment |
| M17-P01-S02 · Obstetrics and gynecology treatment record | Submit reviewed specialty record |
| M17-P01-S03 · Obstetrics and gynecology follow-up | Record specialty follow-up |
| M17-P02-S01 · Pediatrics and neonatology assessment | Save specialty assessment |
| M17-P02-S02 · Pediatrics and neonatology treatment record | Submit reviewed specialty record |
| M17-P02-S03 · Pediatrics and neonatology follow-up | Record specialty follow-up |
| M17-P03-S01 · Cardiology assessment | Save specialty assessment |
| M17-P03-S02 · Cardiology treatment record | Submit reviewed specialty record |
| M17-P03-S03 · Cardiology follow-up | Record specialty follow-up |
| M17-P04-S01 · Dentistry assessment | Save specialty assessment |
| M17-P04-S02 · Dentistry treatment record | Submit reviewed specialty record |
| M17-P04-S03 · Dentistry follow-up | Record specialty follow-up |
| M17-P05-S01 · Dermatology assessment | Save specialty assessment |
| M17-P05-S02 · Dermatology treatment record | Submit reviewed specialty record |
| M17-P05-S03 · Dermatology follow-up | Record specialty follow-up |
| M17-P06-S01 · Endocrinology and chronic disease assessment | Save specialty assessment |
| M17-P06-S02 · Endocrinology and chronic disease treatment record | Submit reviewed specialty record |
| M17-P06-S03 · Endocrinology and chronic disease follow-up | Record specialty follow-up |
| M17-P07-S01 · Oncology assessment | Save specialty assessment |
| M17-P07-S02 · Oncology treatment record | Submit reviewed specialty record |
| M17-P07-S03 · Oncology follow-up | Record specialty follow-up |
| M17-P08-S01 · Rehabilitation assessment | Save specialty assessment |
| M17-P08-S02 · Rehabilitation treatment record | Submit reviewed specialty record |
| M17-P08-S03 · Rehabilitation follow-up | Record specialty follow-up |

### M18 Patient portal, mobile access and proxy accounts

**Finding.** Patient session, consent, appointment-slot and billing ports in the portal service default to refusal. No production replacement was identified in that service’s Java tree. [PatientPorts.java](../../../services/portal-core/src/main/java/org/medicuria/portal/PatientPorts.java)

**Closure.** Connect the existing P03, M32, scheduling and billing authorities. Demonstrate appointment and statement access by the patient and a time-limited proxy, then verify revocation between calls.

**Workflow.** Authenticate, select self or authorized dependent, access permitted records and services. Proxy scope and expiry are checked for each request.  **Lifecycle.** invited → verified → active → suspended/closed. Independent proxy authorization.  [53 tracked requirements](../../../registers/acceptance/modules/M18.json) · [Source specification](../../../registers/acceptance/specifications/M18.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M18-S01 · Patient home | Open next care task |
| M18-S02 · My health record | Open released document |
| M18-S03 · Patient appointment booking | Request appointment |
| M18-S04 · Patient appointment detail | Check in when eligible |
| M18-S05 · Patient messages | Open secure conversation |
| M18-S06 · Patient message composer | Send message |
| M18-S07 · Proxy access management | Request or revoke proxy grant |
| M18-S08 · Patient bills and payments | Start payment |
| M18-S09 · Patient preferences and correction requests | Submit preference or correction |

### M19 Charges, invoices, cashier and payment reconciliation

**Finding.** Native tariffs and ledgers exist. The default external tender provider refuses. A zero patient balance alone is insufficient for consultation clearance. Receipt issuance depends on active localized templates. [BillingService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/billing/BillingService.java) · [UnconfiguredPaymentGateway.java](../../../services/operations-core/src/main/java/org/medicuria/operations/billing/UnconfiguredPaymentGateway.java) · [BillingPrintService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/billing/BillingPrintService.java)

Qualify the site treatment of deposits and advances, tender authority, signed thermal receipts and localized templates. Record whether an external tender is commissioned.

**Closure.** Verify cash and payer settlement independently with scoped native codes. Cover refund, void, remittance, uncertain remote completion and approved bilingual receipts. Qualify external tenders only where commissioned.

**Workflow.** Post charges, issue invoice, take payment and reconcile. Refunds and reversals retain lineage and authorization.  **Lifecycle.** calculated → posted → invoiced → settled. Refund/reversal/dispute branches. Balanced ledger.  [50 tracked requirements](../../../registers/acceptance/modules/M19.json) · [Source specification](../../../registers/acceptance/specifications/M19.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M19-S01 · Billing account | Review draft invoice |
| M19-S02 · Charge capture | Post charge |
| M19-S03 · Invoice review and issue | Issue invoice |
| M19-S04 · Cashier payment | Submit payment |
| M19-S05 · Payment receipt | Print receipt |
| M19-S06 · Refund and reversal | Submit authorized reversal |
| M19-S07 · Cashier shift reconciliation | Close reconciled shift |

### M20 Insurance, payer authorization and claims

**Finding.** M20 has a native M19 ledger adapter. The default payer gateway refuses. Variance handling and remote settlement across a local rollback need evidence. [PayerGateway.java](../../../services/insurance-core/src/main/java/org/medicuria/insurance/PayerGateway.java) · [InsuranceStore.java](../../../services/insurance-core/src/main/java/org/medicuria/insurance/InsuranceStore.java)

**Closure.** Qualify the payer contract and remittance policy. Witness prior authorization, claim, appeal, partial settlement and duplicate or lost replies with a single ledger effect.

**Workflow.** Verify eligibility, seek authorization, assemble claim, submit and reconcile adjudication. Denied and appealed cases retain versions.  **Lifecycle.** eligibility checked → authorized/denied → submitted → adjudicated → settled/appealed. Claim version retained.  [44 tracked requirements](../../../registers/acceptance/modules/M20.json) · [Source specification](../../../registers/acceptance/specifications/M20.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M20-S01 · Payer eligibility review | Record eligibility decision |
| M20-S02 · Payer authorization request | Submit authorization request |
| M20-S03 · Authorization tracking | Open authorization |
| M20-S04 · Claim preparation | Validate claim |
| M20-S05 · Claim submission and adjudication | Record adjudication |
| M20-S06 · Claim appeal and settlement | Submit appeal or reconciliation |

### M21 Procurement and supplier management

**Finding.** ERP, e-invoice and credit-note dispatch refuse. Purchase and receipt documents are specimens. Missing promised dates limit supplier on-time reporting. [ProcurementGovernanceService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/ProcurementGovernanceService.java) · [ProcurementService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/ProcurementService.java)

**Closure.** Prove requisition, independent approval, receipt and reconciliation against the finance contract. Add governed supplier dates and qualify P15/P16 with the business owner.

**Workflow.** Requisition, approve, order, receive and match. Requester cannot approve their own restricted purchase.  **Lifecycle.** requisition → approved → ordered → received → matched → closed. Separation of duties.  [45 tracked requirements](../../../registers/acceptance/modules/M21.json) · [Source specification](../../../registers/acceptance/specifications/M21.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M21-S01 · Procurement requisitions | Open requisition |
| M21-S02 · Requisition editor | Submit requisition |
| M21-S03 · Purchase approval | Approve requisition |
| M21-S04 · Purchase order | Issue purchase order |
| M21-S05 · Goods receipt and invoice matching | Record matched receipt |
| M21-S06 · Supplier directory and qualification | Update supplier qualification |

### M22 General stores and non-medication inventory

**Finding.** Non-serviceable returned stock remains under review. Final disposition, cold-chain records and the boundary between medication and general stock need qualification. [StockControlService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/StockControlService.java)

**Closure.** Trace a batch from return to independent disposition, block quarantine from issue, and verify stale temperature, duplicate return and concurrent issue.

**Workflow.** Receive, inspect, make available, issue and count. Adjustments require explained movements.  **Lifecycle.** receive → quarantine/available → reserve → issue → return/adjust. Stock never silently overwritten.  [41 tracked requirements](../../../registers/acceptance/modules/M22.json) · [Source specification](../../../registers/acceptance/specifications/M22.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M22-S01 · Stores inventory | Open stock item |
| M22-S02 · Stores receipt | Receive goods |
| M22-S03 · Stock request and issue | Issue approved stock |
| M22-S04 · Stock transfer and return | Record movement |
| M22-S05 · Stock count and adjustment | Approve adjustment |

### M23 Assets, biomedical maintenance and facilities

**Finding.** A fenced preventive-maintenance planner exists. An operational scheduler invoking it was not identified in deployment tooling. Safe return to service still needs biomedical approval. [MaintenanceService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/MaintenanceService.java)

**Closure.** Run the planner using a scoped service identity. Stop it across a due time, recover without duplicate jobs, and confirm an unsafe asset stays unavailable to allocation.

**Workflow.** Register, commission, maintain and release asset. Unsafe equipment is blocked from allocation.  **Lifecycle.** registered → commissioned → active → maintenance → returned/retired. Unsafe devices unavailable.  [40 tracked requirements](../../../registers/acceptance/modules/M23.json) · [Source specification](../../../registers/acceptance/specifications/M23.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M23-S01 · Asset register | Open asset |
| M23-S02 · Asset detail and commissioning | Record commissioning decision |
| M23-S03 · Maintenance work orders | Open work order |
| M23-S04 · Maintenance execution | Submit maintenance record |
| M23-S05 · Asset return to service or retirement | Approve asset disposition |

### M24 Human resources, staffing and payroll

**Finding.** Payroll distinguishes payment instruction from external settlement. Statutory inputs, confidential personnel records and retention decisions remain open. Attendance demo evidence does not cover a physical hospital gate. [PayrollService.java](../../../services/hr-payroll-core/src/main/java/org/medicuria/hr/PayrollService.java) · [TimeService.java](../../../services/hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java)

The staff contact and confidential-document requirements still need field-level mapping. Assess retention of identifiable idempotency responses and demonstrate private employee-only reads. [PR 478](https://github.com/Opesware-Technologies/medicuria/pull/478) exercised four synthetic gate crossings including the attendant route. The staff member and attendant still need a physical device, gate and printed badge drill.

**Closure.** Verify jurisdictional tables, segregation, confidentiality and payroll reconciliation. Witness the employee poster scan and gate-attendant badge scan on installed equipment, then validate nurse roster access separately.

**Workflow.** Maintain employment, roster, approve attendance, calculate and approve payroll. Clinical privilege approval remains M33.  **Lifecycle.** employed → rostered → attendance-approved → payroll-approved → paid. Clinical privileges separate.  [43 tracked requirements](../../../registers/acceptance/modules/M24.json) · [Source specification](../../../registers/acceptance/specifications/M24.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M24-S01 · Staff directory | Open staff profile |
| M24-S02 · Employment record | Save employment change |
| M24-S03 · Staff roster | Publish reviewed roster |
| M24-S04 · Attendance and leave review | Approve attendance |
| M24-S05 · Payroll preparation | Submit payroll batch |
| M24-S06 · Payroll approval and payment reconciliation | Approve payroll release |

### M25 Transport and ambulance coordination

**Finding.** Transport consent and acceptance proofs bind to a trip. Patient correlation and the accepting team’s independently confirmed identity remain unproven. The GPS adapter defaults to disconnected. [TransportHandoverGuard.java](../../../services/operations-core/src/main/java/org/medicuria/operations/TransportHandoverGuard.java) · [GpsProviderAdapter.java](../../../services/operations-core/src/main/java/org/medicuria/operations/GpsProviderAdapter.java)

**Closure.** Qualify a privacy-preserving patient-bound transfer and provider location feed. Exercise the wrong receiver, expired proof, stale fix and outage through dispatch and arrival.

**Workflow.** Request, assign, dispatch, travel, receive and close. Transport tracking must expose stale location.  **Lifecycle.** requested → assigned → dispatched → arrived → completed. Cancellation/escalation. Handover record.  [40 tracked requirements](../../../registers/acceptance/modules/M25.json) · [Source specification](../../../registers/acceptance/specifications/M25.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M25-S01 · Transport dispatch board | Assign transport |
| M25-S02 · Transport request | Submit transport request |
| M25-S03 · Dispatch assignment | Dispatch assigned vehicle |
| M25-S04 · Transport execution and handover | Complete handover |
| M25-S05 · Transport history and exceptions | Record exception resolution |

### M26 Catering and dietary orders

**Finding.** After an allergy becomes unknown, nutrition can retain the last feed until expiry. The hospital must govern meal and freshness windows. The print service marks its output nonissuable. [AllergyFeedProjection.java](../../../services/clinical-core/src/main/java/org/medicuria/allergy/AllergyFeedProjection.java) · [PrintService.java](../../../services/nutrition-core/src/main/java/org/medicuria/nutrition/PrintService.java)

**Closure.** Stop unissued meals on a versioned withdrawal, withstand reordered delivery, and verify the ward/patient check and a reviewed label before dispatch.

**Workflow.** Prescribe diet, reconcile restrictions, prepare, deliver and acknowledge. Bed moves and fasting changes trigger review.  **Lifecycle.** prescribed → checked → prepared → delivered → acknowledged. Dietary restrictions reconciled.  [37 tracked requirements](../../../registers/acceptance/modules/M26.json) · [Source specification](../../../registers/acceptance/specifications/M26.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M26-S01 · Dietary patient worklist | Open dietary order |
| M26-S02 · Dietary order | Submit dietary order |
| M26-S03 · Meal production plan | Release production plan |
| M26-S04 · Meal delivery and acknowledgement | Record delivery outcome |

### M27 Mortuary and decedent release

**Finding.** The custody/release record is a specimen. Independent death confirmation, legal holds, signature and retention need site evidence. [MortuaryStore.java](../../../services/operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryStore.java) · [MortuaryConfig.java](../../../services/operations-core/src/main/java/org/medicuria/operations/mortuary/MortuaryConfig.java)

**Closure.** Verify the institution’s identity and confirmation authorities, hold-versus-release race, independent release, approved P17 and credential rotation.

**Workflow.** Receive, establish identity, store, authorize and release with documented chain of custody.  **Lifecycle.** received → identified → stored → release-authorized → released. Chain of custody and dual checks.  [41 tracked requirements](../../../registers/acceptance/modules/M27.json) · [Source specification](../../../registers/acceptance/specifications/M27.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M27-S01 · Mortuary register | Open custody record |
| M27-S02 · Mortuary intake | Record intake |
| M27-S03 · Storage and custody transfer | Record custody transfer |
| M27-S04 · Decedent release review | Authorize release |
| M27-S05 · Decedent handover record | Confirm release |

### M28 Hospital operations and business intelligence

**Finding.** Ingestion can stall if the overlap exceeds its page budget without advancing the cursor. Repeated overlapping cohort releases lack a privacy assessment. Report processing and export expiry need a verified scheduler. [Feed.java](../../../services/analytics-feed/src/main/java/org/medicuria/analyticsfeed/Feed.java) · [ReportService.java](../../../services/analytics-core/src/main/java/org/medicuria/analytics/ReportService.java) · [DomainRulesTest.java](../../../services/analytics-core/src/test/java/org/medicuria/analytics/DomainRulesTest.java)

The review branch repairs the feed cursor, with restart and previous-schema upgrade coverage. [PR 485](https://github.com/Opesware-Technologies/medicuria/pull/485)

Complementary suppression exists within a currency partition. Review disclosures across overlapping releases. The analytics permission vocabulary has 22 entries, including policy management and approval, and the browser proxy caps an individual grant list at 20. Identity governance should reconcile approved bundles while preserving least privilege. Verify independently current revocation on every permitted ingress.

**Closure.** Persist progress within equal timestamps, restart under backlog and reach the newest record. Verify the P03 staff and service ingress, cross-release privacy, report reproducibility and independent expiry.

**Workflow.** Select authorized scope, inspect freshness and definitions, drill down and export with disclosure controls.  **Lifecycle.** ingested → validated → published → revised. Source freshness and access scope visible.  [40 tracked requirements](../../../registers/acceptance/modules/M28.json) · [Source specification](../../../registers/acceptance/specifications/M28.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M28-S01 · Hospital operations dashboard | Open operational worklist |
| M28-S02 · Clinical service analytics | Inspect measure breakdown |
| M28-S03 · Financial analytics | Inspect financial breakdown |
| M28-S04 · Report catalogue and execution | Run authorized report |
| M28-S05 · Report export and history | Download authorized export |

### M29 Facility, department, location and service configuration

**Finding.** Impact calculation derives descendants from a 500-row hierarchy view without carrying its truncation signal. A large hierarchy can yield an incomplete impact result. [M29HierarchyService.java](../../../services/operations-core/src/main/java/org/medicuria/operations/M29HierarchyService.java)

The review branch traverses all 521 scoped descendants in the regression fixture. [PR 481](https://github.com/Opesware-Technologies/medicuria/pull/481)

**Closure.** Independently verify the scoped subtree during publication. Verify with more than 500 nodes, concurrent moves and a separate hospital.

**Workflow.** Draft configuration, validate dependencies, review impact and publish version. Cannot silently invalidate active care.  **Lifecycle.** draft → reviewed → published → superseded. Versioned impact analysis.  [37 tracked requirements](../../../registers/acceptance/modules/M29.json) · [Source specification](../../../registers/acceptance/specifications/M29.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M29-S01 · Facility hierarchy | Open configuration node |
| M29-S02 · Location and service editor | Submit configuration draft |
| M29-S03 · Service catalogue | Open service configuration |
| M29-S04 · Configuration impact and publication | Publish reviewed configuration |

### M30 Terminology, formularies and clinical rule content

**Finding.** A reviewed package can exist without an M08 consumer. Generic evaluation accepts caller facts and is advisory. Approved formulary, unit and safety content must be versioned. [PackageService.java](../../../services/clinical-content-core/src/main/java/org/medicuria/content/PackageService.java) · [FormularyService.java](../../../services/clinical-content-core/src/main/java/org/medicuria/content/FormularyService.java)

**Closure.** Connect governed package activation and withdrawal to prescribing. Verify rollback, older pinned orders, safe rejection of retired material and independent content approval.

**Workflow.** Import, validate, approve, activate and monitor. Immutable versions and approved rollback are required.  **Lifecycle.** imported → validated → clinically approved → activated → retired/rolled back. Version pinned per decision.  [42 tracked requirements](../../../registers/acceptance/modules/M30.json) · [Source specification](../../../registers/acceptance/specifications/M30.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M30-S01 · Terminology browser | Inspect concept |
| M30-S02 · Formulary editor | Submit formulary change |
| M30-S03 · Clinical rule package workbench | Open validation results |
| M30-S04 · Content validation and approval | Approve content package |
| M30-S05 · Content activation and rollback | Activate approved package |

### M31 Forms, templates, documents and signatures

**Finding.** The shipped e-signature provider is unconfigured. Document lifecycle and template editing exist, while signer proof and approved issued documents remain outstanding. [ESignatureProvider.java](../../../services/operations-core/src/main/java/org/medicuria/operations/ESignatureProvider.java)

**Closure.** Integrate an approved provider and demonstrate signer, content digest, amended document, revoked credential and independent verification of a printed or exported copy.

**Workflow.** Design, preview, validate, approve and publish template. Signed documents preserve original version and amendments.  **Lifecycle.** template draft → approved → published. Document draft → signed → amended. Schema version preserved.  [45 tracked requirements](../../../registers/acceptance/modules/M31.json) · [Source specification](../../../registers/acceptance/specifications/M31.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M31-S01 · Template catalogue | Open template |
| M31-S02 · Template editor | Save template draft |
| M31-S03 · Template preview and approval | Approve template version |
| M31-S04 · Document workbench | Save document draft |
| M31-S05 · Document signature and amendment | Sign reviewed document |
| M31-S06 · Document archive and print | Print authorized document |

### M32 Consent, privacy and disclosure governance

**Finding.** Privacy has a directive and disclosure lifecycle. Production enforcement depends on configured providers. Erasure fulfillment records a supplied reference and needs evidence from each data owner. [PrivacyStore.java](../../../services/privacy-core/src/main/java/org/medicuria/privacy/PrivacyStore.java) · [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java)

On the original audit base, the old login assertion and retained private state after session expiry are reproducible. At `9c2d5b02`, the hosted M32 build passed. A confirmed HTTP 401 clears the private workspace. A write-only 403 triggers a fresh authorized read. A residual issue remains when that subsequent read also returns 403. The legal-hold and erasure lists hide the records, but their independent creation forms can continue showing the subject or basis reference entered before access changed. Retire the denied panel's sensitive draft after a denied read, preserve the authorized-read case, and rerun both flows in English and French. Site identity and consent-provider verification remain open. [PR 486](https://github.com/Opesware-Technologies/medicuria/pull/486)

**Closure.** Test revocation at time of use, outage and purpose-limited disclosure. Prove the owning service’s completion receipt, legal hold precedence and independent approval.

**Workflow.** Record directive or other applicable authority, verify scope, enforce restrictions and manage revocation. Retention obligations remain separate.  **Lifecycle.** proposed → verified → active → expired/revoked/superseded. Purpose, subject and recipient scope.  [43 tracked requirements](../../../registers/acceptance/modules/M32.json) · [Source specification](../../../registers/acceptance/specifications/M32.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M32-S01 · Consent and privacy overview | Open directive |
| M32-S02 · Consent directive capture | Submit directive |
| M32-S03 · Consent verification and revocation | Record directive decision |
| M32-S04 · Disclosure request review | Authorize scoped disclosure |
| M32-S05 · Privacy requests and incidents | Open privacy case |

### M33 Identity, access and workforce privileges

**Finding.** Grant administration has a restricted identity-database configuration. Staff-session revocation and break-glass have no accepted end-to-end evidence for the facility deployment. [screens-service.mjs](../../../apps/web/lib/m33/screens-service.mjs) · [grant-admin-service.mjs](../../../apps/web/lib/m33/grant-admin-service.mjs)

**Closure.** With the real P03 issuer, alter a grant during an active session, verify propagation and denial across facilities, and review emergency access with the independent approver.

**Workflow.** Verify workforce, grant scoped and expiring access, review and revoke. Privileged access is independently approved.  **Lifecycle.** invited → verified → credentialed → active → revoked. Role/privilege approval and expiry.  [47 tracked requirements](../../../registers/acceptance/modules/M33.json) · [Source specification](../../../registers/acceptance/specifications/M33.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M33-S01 · Workforce accounts | Open workforce account |
| M33-S02 · Account onboarding and verification | Activate verified account |
| M33-S03 · Role and permission policy | Submit policy change |
| M33-S04 · Clinical privilege review | Approve scoped privilege |
| M33-S05 · Access reviews and revocation | Revoke selected access |
| M33-S06 · Sessions and authentication security | Revoke session |
| M33-S07 · Emergency access review | Record emergency access review |

### M34 Audit, provenance and evidence retention

**Finding.** The relay supports pending independent attestation. The #493 commissioning command confirms expected stream coverage. The worker itself still needs a durable per-source recent successful poll and a tested freshness policy. The audit store reports an unconnected signed-object manifest. Later appends can invalidate approval based on the stream head. [AuditStore.java](../../../services/audit-core/src/main/java/org/medicuria/auditcore/AuditStore.java) · [Relay.java](../../../services/audit-relay/src/main/java/org/medicuria/auditrelay/Relay.java)

Three implemented audit operations are absent from the published contract: provenance lookup, retention hold and rescission. The login-route test also expects the old direct operations login. The review branch covers all 16 operations and the unified login route. One of 14 authenticated audit reads in the desktop demo returned 503. [PR 484](https://github.com/Opesware-Technologies/medicuria/pull/484)

**Closure.** Agree the bounded manifest semantics. Demonstrate append versus actual integrity failure, independent archival signatures, relay recovery and verified retrieval with no disclosure.

**Workflow.** Search within authorized purpose, inspect evidence and chain, export with control. Application users cannot erase audit evidence.  **Lifecycle.** captured → sealed → archived → verified. Retention/disposal authorized and evidenced.  [41 tracked requirements](../../../registers/acceptance/modules/M34.json) · [Source specification](../../../registers/acceptance/specifications/M34.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M34-S01 · Audit search | Search authorized evidence |
| M34-S02 · Audit event detail | Inspect related events |
| M34-S03 · Clinical provenance timeline | Open original revision |
| M34-S04 · Audit evidence export | Create controlled evidence export |
| M34-S05 · Retention hold and disposal review | Approve eligible retention action |

### M35 Interoperability and API developer product

**Finding.** FHIR and HL7 adapters exist. Six implemented POST operations are missing from the published OpenAPI. Developer credentials remain NOT_ISSUED under the current schema. [IntegrationApi.java](../../../services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/IntegrationApi.java) · [OutboundAdapterConfiguration.java](../../../services/integration-management-core/src/main/java/org/medicuria/integrationmanagement/OutboundAdapterConfiguration.java) · [V001__m35_partner_integration_control.sql](../../../services/integration-management-core/db/migration/V001__m35_partner_integration_control.sql)

The six additional operations concern event types, delivery execution and scheduling, and dead-letter resolution. Method/path comparison found 19 implemented versus 13 contracted on main and 19 of 19 on the review branch. [PR 480](https://github.com/Opesware-Technologies/medicuria/pull/480)

**Closure.** Reconcile operation parity and governed credential lifecycle. With a partner endpoint, prove conformance, duplicate/delayed acknowledgement and bounded dead-letter replay.

**Workflow.** Onboard partner, scope credentials, test contracts, enable traffic. Failed messages quarantine and replay requires effect-aware review.  **Lifecycle.** partner onboarded → tested → enabled → suspended → retired. Versioned contract and replay controls.  [44 tracked requirements](../../../registers/acceptance/modules/M35.json) · [Source specification](../../../registers/acceptance/specifications/M35.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M35-S01 · Partner integration directory | Open partner integration |
| M35-S02 · Developer API catalogue | Open endpoint documentation |
| M35-S03 · Developer application and credentials | Request scoped credentials |
| M35-S04 · Integration message monitor | Open message trace |
| M35-S05 · Mapping and contract validation | Approve mapping version |
| M35-S06 · Quarantine and replay review | Authorize controlled replay |

### M36 Device, analyzer and bedside gateway integration

**Finding.** Device enrollment and time-qualified patient associations exist. The M09 bedside consumer and patient merge/unmerge integration remain open. [M36Service.java](../../../services/operations-core/src/main/java/org/medicuria/operations/devices/M36Service.java) · [ProductionCompositionRoot.java](../../../services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java)

**Closure.** Qualify facility device identity. Verify reassignment, merge, revoked device, mismatched bedside event and preservation of the original observation attribution.

**Workflow.** Enroll, map, associate patient, validate feeds. Identity or clock ambiguity quarantines data before clinical use.  **Lifecycle.** enrolled → mapped → active → quarantined/retired. Patient-device association and clock quality.  [42 tracked requirements](../../../registers/acceptance/modules/M36.json) · [Source specification](../../../registers/acceptance/specifications/M36.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M36-S01 · Device and gateway fleet | Open device |
| M36-S02 · Device enrolment and mapping | Submit device enrolment |
| M36-S03 · Patient device association | Confirm association |
| M36-S04 · Device data review and quarantine | Release validated observation |
| M36-S05 · Gateway diagnostics | Run authorized diagnostic |

### M37 Notifications, communication and escalation

**Finding.** Patient-contact resolution refuses in the shipped configuration. Rate limiting is per process. Dispatch and receipt recovery need an independent provider. [NotificationConfig.java](../../../services/operations-core/src/main/java/org/medicuria/operations/NotificationConfig.java) · [NotificationRateLimiter.java](../../../services/operations-core/src/main/java/org/medicuria/operations/NotificationRateLimiter.java)

Overdue escalation records a state transition without selecting and notifying a named covering clinician. After escalation, acknowledgement eligibility is broader than the named responsibility specified for critical alerts. Bind escalation and acknowledgement to the accountable roster assignment and test reassignment and expiry.

**Closure.** Bind contact and consent resolution, qualify provider receipts and shift escalation, and prove limits across two workers and a restart.

**Workflow.** Queue and deliver, then separately track acknowledgement. Critical escalation requires named clinical responsibility.  **Lifecycle.** queued → delivered → acknowledged. Retry/escalate/failed. Delivery is not clinical acknowledgement.  [38 tracked requirements](../../../registers/acceptance/modules/M37.json) · [Source specification](../../../registers/acceptance/specifications/M37.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M37-S01 · Notification inbox | Open notification |
| M37-S02 · Notification detail and acknowledgement | Acknowledge responsibility |
| M37-S03 · Communication template and routing | Submit routing change |
| M37-S04 · Delivery failures and escalation | Resolve delivery failure |

### M38 Offline synchronization and ownership reconciliation

**Finding.** Offline sync distinguishes accepted-pending from applied. The domain publisher and outcome handoff remain unproven. Native clients already import the offline adapter. [SyncService.java](../../../services/offline-sync-core/src/main/java/org/medicuria/offline/SyncService.java)

**Closure.** Choose an approved command, bind the publisher to its owner and verify one durable domain effect across disconnect, duplicate delivery, conflict, grant expiry and reconnection.

**Workflow.** Queue locally, validate ownership and versions, synchronize or conflict. Unknown status never appears as saved centrally.  **Lifecycle.** queued → validated → applied/conflicted → reviewed → reconciled. Ownership epoch enforced.  [42 tracked requirements](../../../registers/acceptance/modules/M38.json) · [Source specification](../../../registers/acceptance/specifications/M38.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M38-S01 · Offline synchronization status | Inspect pending changes |
| M38-S02 · Pending changes queue | Open pending change |
| M38-S03 · Synchronization conflict review | Submit reviewed resolution |
| M38-S04 · Ownership transfer review | Authorize qualified transfer |
| M38-S05 · Reconciliation history | Inspect reconciled record |

### M39 Tenant and cell lifecycle, routing and fleet releases

**Finding.** A PostgreSQL fencing lease exists. The audited clinical write path did not establish acquisition of that lease inside its mutation transaction. Migration records external copy evidence. [PgCellFenceLease.java](../../../services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/edge/PgCellFenceLease.java) · [MigrationService.java](../../../services/cell-lifecycle-core/src/main/java/org/medicuria/fleet/MigrationService.java)

**Closure.** Exercise two cells and one in-flight writer. Fence the old epoch before promotion, validate copy digest and interruption recovery, then prove no second writable primary.

**Workflow.** Provision, qualify, activate, stage releases and observe. Migration freezes and fences before route change.  **Lifecycle.** provisioning → qualified → active → draining → fenced → migrated/retired. One authoritative placement.  [40 tracked requirements](../../../registers/acceptance/modules/M39.json) · [Source specification](../../../registers/acceptance/specifications/M39.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M39-S01 · Tenant and cell fleet | Open cell |
| M39-S02 · Tenant provisioning | Submit provisioning plan |
| M39-S03 · Cell qualification | Approve cell activation |
| M39-S04 · Fleet release rollout | Start approved staged release |
| M39-S05 · Cell migration and routing | Advance permitted migration step |

### M40 Reliability, backup, recovery and operational telemetry

**Finding.** Backup and point-in-time recovery tooling exists. Target-hospital restore duration, data-loss window and controlled reopening have no independently witnessed evidence. [m40_pitr_drill.py](../../../tools/m40_pitr_drill.py) · [M40_recovery_runbook.md](../../runbooks/M40_recovery_runbook.md)

**Closure.** Restore DB, files, identity, keys and audit history on target hardware. Reconcile outstanding financial and clinical effects with outbound delivery quarantined. Obtain independent authority before reopening.

**Workflow.** Monitor, respond, restore in isolation, reconcile and verify before reopening writes or external effects.  **Lifecycle.** protected → monitored → incident → recovered → verified. Independent restore evidence.  [46 tracked requirements](../../../registers/acceptance/modules/M40.json) · [Source specification](../../../registers/acceptance/specifications/M40.json)

| Screen | Workflow action requiring acceptance |
| --- | --- |
| M40-S01 · Service health and capacity | Open incident investigation |
| M40-S02 · Incident workspace | Record incident action |
| M40-S03 · Backup catalogue and verification | Open backup set |
| M40-S04 · Recovery plan and execution | Advance verified recovery step |
| M40-S05 · Recovery validation and reopening | Authorize scoped reopening |
| M40-S06 · Operational telemetry explorer | Inspect failure trace |

## Security and resilience

These checks apply to the candidate build and enabled services in each hospital cell. Evidence from a controlled provider or a disposable database is listed separately from site qualification. The closure owner should record the applicable screen and service, result at each boundary, and independent reviewer.

| Control | What the audit established | Required closure and owner |
| --- | --- | --- |
| Workforce identity and revocation | P03 implements signed token, issuer, audience, introspection and workforce checks. Controlled tests exercised revocation, stale shifts and unavailable authorities. Some service entry points rely on their deployment boundary. | Identity and security verify every allowed ingress with the site issuer, grant revision, expired session, service audience and current facility. Demonstrate that revocation propagates during an active session. |
| Patient, purpose, consent and emergency access | Consent and care-scope authority are configurable. Several unconfigured workflows refuse. Deployment-specific privacy checks may also be optional. | Privacy, clinical and IAM owners verify the deployed providers, patient/purpose binding, proxy withdrawal, scoped emergency expiry and subsequent independent review. |
| Hospital isolation and database privilege | Selected services have restricted-role tests. An inventory-wide assertion does not establish isolation for every write, projection, search, attachment or export. | Data owners run two-facility and two-cell tests with distinct restricted roles, confirm row-level security is forced, and review runtime versus migrator privilege. |
| Record integrity, segregation and uncertain saves | Selected registration, attendance, pharmacy, billing and inventory paths have retry or persistence evidence. Browser sweeps cover navigation and layout. | Domain owners verify commit/reload, separate approvers, conflicting edits, lost reply, retry, audit read-back and atomic rollback for each applicable form. Preserve the original receipt and revision. |
| Patient identity and device provenance | Clinical device verification, bedside identity, crossmatch revocation and several owner-issued proofs require integration. | Biomedical and clinical owners witness signed inputs through the receiving workflow, device reassignment, withdrawal, late results and safe refusal. |
| Audit, keys and exports | Audit delivery can await attestation. A signed-object manifest is unconnected. Keys, credentials and trust roots belong to the site. | Security and the data owners qualify independent archive verification, key and certificate rotation, log redaction, bounded exports and access after revocation. |
| Event delivery, replay and external side effects | Production paths include outbox, inbox, retry and offline pending states. Some paths have no confirmed owner receipt. | Module owners and SRE demonstrate recovery after worker restart, deduplication, owner acknowledgements, version-gap recovery and disabled external delivery during projection rebuild. |
| Load, resource exhaustion and alerting | Architecture sets a 99.95% monthly request target and per-cell indicators. No site soak or capacity acceptance is established here. | SRE exercises the approved workload profile, 72-hour soak, 15-minute double load and loss of a failure domain. Record observed latency, errors, queue age, disk/WAL growth, clinical prioritization and on-call acknowledgement. |
| Partitions, offline state and restart | Native clients contain offline adapters. A queue acknowledgement can precede an authoritative domain write. The earlier desktop bootstrap reported a repeated-role failure. | Offline, fleet and deployment owners prove fencing, reconciliation, clean installation followed by repeat startup and no re-execution of an acknowledged external action. |
| Disaster recovery and change control | Recovery tools exercise synthetic data and controlled providers. Hospital keys, topology, measured recovery objectives and independent reopening are outstanding. | SRE, security and clinical operations restore the full candidate into the target topology, reconcile effects with egress stopped, measure RPO/RTO, rehearse rollback and authorize reopening. |
| Build, supply chain and deployment | Digest inputs, migration roles and a deployment manager exist. Clean-server bootstrap, administrator federation/MFA, offline payloads and five deployment profiles have open qualification items. Required CI on prior candidates was blocked before job execution. | Release engineering pins and verifies images and dependencies, proves upgrade and rollback on each commissioned profile, and records actual CI completion against both the PR and release SHA. |

Source references include [architecture §§21–31](../../authority/MEDICURIA_Platform_Architecture_v2.1.md), [facility inputs](../../../deploy/production/REQUIRED_INPUTS.md), [deployment-manager implementation status](../../deployment-manager/IMPLEMENTATION_STATUS.json), [form persistence evidence](FORM_PERSISTENCE_FINDINGS_2026-11-28.json) and [the synthetic desktop report](evidence/ui-2026-11-29/desktop-preview-runtime.json).

### Architecture recovery and resistance drills

The following 18 entries preserve the identifiers and expected outcomes from architecture §28. Independent approval of the complete recipe set on the target topology is open. Execute controlled failure simulations on isolated synthetic infrastructure and record results at the release SHA.

| Recipe | Required outcome |
| --- | --- |
| R01 Safety race | Each assessment uses a valid serialized revision; no stale authorizations represented as current; later changes create review tasks |
| R02 Handover race | Pre-consume cancel denies; post-consume cancel creates stop/reconciliation; no ticket reuse or duplicate stock decrement |
| R03 Atomic rollback | All transaction records absent or all committed; denial/failure audit independent |
| R04 Tenant isolation | No unauthorized data, object download or writes; denial evidence without PHI leakage |
| R05 Constraint contention | At most one active bed occupant; no negative available stock; valid conflict errors |
| R06 Delivery disorder | One effect per business ID; gap quarantine/reconciliation; no stale overwrite |
| R07 CDC interruption | All committed events recovered, no invalid cleanup; drain within measured recovery window without clinical SLO breach |
| R08 Cache loss | Authoritative workload stays within agreed limits, optional work shed; no authorization leakage |
| R09 Fenced failover | No simultaneous writable primary; acknowledged commits retained for covered failure; RTO measured |
| R10 Older restore | Egress stays quarantined; reconciliation identifies newer effects; no repeat action after resume |
| R11 Audit outage | Archive backlog retained; local failure blocks exports and triggers tested accountable clinical path |
| R12 Offline ownership | Promotion refused absent proof; stale epochs rejected; provisional records remain reviewable |
| R13 Identity/consent | Online target propagation recorded; disconnected limitation explicit; emergency grant scoped/audited |
| R14 Critical result | Result remains unacknowledged until authorized human ack; escalation reaches configured responsible role |
| R15 Rebuild | Counts/version watermarks reconcile; side-effect consumers disabled for replay |
| R16 Bad rollout | Contract gate blocks or canary halts; other cells unaffected within documented dependencies |
| R17 Soak and surge | Declared latency/error budgets met; no lost committed actions or monotonic backlog/memory leak |
| R18 Standards/contracts | Expected acceptance/rejection; no unresolved critical conformance failures |

## Cross-module workflows and platform controls

All 72 of the following items are recorded as unverified in the platform matrix. The descriptions give the workflow or expected outcome. For T01–T20, W01–W14 and each applicable hazard, preserve inputs, authoritative outputs, denial results, recovery and a dated reviewer decision for the candidate build. For P01–P18, qualify actual issuance, actor, supported locale, version and retrieval with the document owner. [Platform matrix](../../../registers/acceptance/platform.json)

### Fourteen cross-module journeys

| Evidence ID | Required outcome or item |
| --- | --- |
| PLATFORM-W01 | Outpatient visit. Normal: M01-S01 → M01-S03 → M04-S01/S02 → M03-S03 → M05-S01/S02 → M05-S04. Alternate: New identity M01-S02; provisional identity M03-S02; duplicate review M01-S05; urgent escalation takes precedence over routine queue |
| PLATFORM-W02 | Scheduled arrival. Normal: M02-S01 → M02-S02 → M02-S03 → M04-S02. Alternate: Slot conflict retains request and offers alternatives; cancellation/no-show in appointment detail with reason; waitlist M02-S04 |
| PLATFORM-W03 | Laboratory. Normal: M11-S02 → M11-S01 → M11-S03 → M11-S04 → M11-S05/S06 → M11-S07 → M11-S09. Alternate: Rejection at receipt returns recollection task; critical finding creates M11-S08; amendment preserves original report and re-notifies affected recipients |
| PLATFORM-W04 | Imaging. Normal: M12-S02 → M12-S03 → M12-S04 → M12-S05/S06 → M12-S07. Alternate: Failed screening routes to authorized reviewer; PACS outage shows unavailable status; signed report correction uses amendment |
| PLATFORM-W05 | Medication. Normal: M08-S02 → M08-S03 → M08-S04 → M13-S01/S02 → M13-S03 → M13-S04 → M09-S01/S02/S03. Alternate: Missing safety facts block or use approved override; cancellation M08-S06; lost release response M13-S05; held/refused dose M09-S04 |
| PLATFORM-W06 | Admission to discharge. Normal: M04-S03 → M04-S04 → M04-S02 → M10-S02/S03 → M04-S06 → M04-S07. Alternate: Transfer M04-S05 requires acceptance; bed conflict returns board; pending results remain assigned after discharge; discharge cancellation is versioned |
| PLATFORM-W07 | Patient payment. Normal: M19-S01/S02 → M19-S03 → M19-S04 → M19-S05 → M19-S07. Alternate: Gateway timeout is unknown pending status lookup; no second charge; refund M19-S06; insurance flow M20-S01–S06 |
| PLATFORM-W08 | Referral. Normal: M16-S02 → M16-S03 → M16-S04 → M16-S05. Alternate: Rejection returns responsibility; no acknowledgement remains outstanding; external transmission uses disclosure authority |
| PLATFORM-W09 | Patient/proxy portal. Normal: G-S01/S02 → M18-S01 → M18-S02/S03/S05/S08. Alternate: Proxy selection visibly changes subject; expired/revoked scope removes access; unreleased results remain inaccessible; payment outcome uses durable lookup |
| PLATFORM-W10 | Surgery. Normal: M14-S02 → M14-S01 → M14-S03 → M14-S04/S05 → M14-S06. Alternate: Missing consent/checklist uses approved emergency exception or blocks; cancelled case preserves preparation records |
| PLATFORM-W11 | Transfusion. Normal: M15-S02 → M15-S01 → M15-S03 → M15-S04 → M15-S05 → M15-S06. Alternate: Compatibility or identity mismatch blocks; reaction record escalates; returned unit requires review before reuse |
| PLATFORM-W12 | Offline continuity. Normal: G-S10 → M38-S01/S02 → authoritative local clinical screens if available → M38-S05. Alternate: Device-only drafts remain pending; conflicts go to M38-S03; ownership cannot transfer without M38-S04 fencing evidence |
| PLATFORM-W13 | Privacy disclosure. Normal: M32-S01/S02/S03 → M32-S04 → M31-S06 or scoped export. Alternate: Restricted scope, revoked authority or missing evidence returns for review; access and export audit recorded |
| PLATFORM-W14 | Platform recovery. Normal: M40-S01/S02 → M40-S03/S04 → M40-S05. Alternate: External side effects remain disabled until reconciliation; incomplete audit/object/key recovery blocks reopening |

### Security, integrity and recovery scenarios

| Evidence ID | Required outcome or item |
| --- | --- |
| PLATFORM-T01 | Concurrent allergy change and medication order: Correct serial outcome, recorded input revision and reassessment |
| PLATFORM-T02 | Retry after response loss: One business effect, original result returned |
| PLATFORM-T03 | Same key, different request: Conflict, no new effect |
| PLATFORM-T04 | Forged tenant/routing identifier: No disclosure/mutation; denial audited |
| PLATFORM-T05 | Competing bed/stock operations: Capacity/quantity invariant preserved |
| PLATFORM-T06 | Failure between state and outbox persistence: Entire transaction rolls back |
| PLATFORM-T07 | Kafka/CDC outage/restart: Backlog recovered within storage budget; no duplicate effects |
| PLATFORM-T08 | Duplicate/out-of-order events: Correct deduplication and version-gap handling |
| PLATFORM-T09 | Projection replay: Validated rebuild without external side effects |
| PLATFORM-T10 | Redis lost at peak: Approved clinical degradation limits maintained |
| PLATFORM-T11 | Primary DB lost: Fenced failover, measured RPO/RTO, no split brain |
| PLATFORM-T12 | Restore independent backup: Clinical records, objects, keys and audits reconcile |
| PLATFORM-T13 | Read after successful write: Version-aware response or authoritative fallback |
| PLATFORM-T14 | Audit capture unavailable: Export blocked; approved emergency procedure exercised |
| PLATFORM-T15 | Internet outage/reconnect: Approved local work continues; conflicts visible |
| PLATFORM-T16 | Identity revoked/offline grant expired: No silent indefinite authorization |
| PLATFORM-T17 | Critical lab result notification fails: Acknowledgement/escalation remains durable |
| PLATFORM-T18 | Bad release/incompatible event: Contained rollout and documented recovery |
| PLATFORM-T19 | 72-hour soak plus peak/surge: No unbounded backlog/leaks or unacceptable tail latency |
| PLATFORM-T20 | API/FHIR validation: Pinned validators and negative/compatibility tests pass |

### Patient safety and privacy hazards

| Evidence ID | Required outcome or item |
| --- | --- |
| PLATFORM-H01 | Wrong patient/action: M01/M36 identity and wristband/device checks; clinical operations; evidence Wrong-ID, merge/unmerge and device reassignment tests |
| PLATFORM-H02 | Stale allergy/order: M07/M08 shared guard and versioned release; prescribing lead; evidence Concurrent change/release cancellation traces |
| PLATFORM-H03 | Duplicate dose/dispense/payment: M09/M13/M19 stable business IDs and idempotency; evidence Response loss and crash-position tests |
| PLATFORM-H04 | Incorrect unit/dose/rule: M30 versioned content, unit validation, pharmacist approval; evidence Golden cases, boundary tests, rule rollback |
| PLATFORM-H05 | Missed critical result: M11/M37 acknowledgement owner and escalation; evidence Delivery failure, shift change and non-response drills |
| PLATFORM-H06 | Conflicting offline records: M38 ownership epochs and conflict queue; evidence Partition/reconnect and stale-writer tests |
| PLATFORM-H07 | Unauthorized disclosure: M32/M33 patient/purpose policies, export gates; evidence Negative access/proxy/revocation cases |
| PLATFORM-H08 | Loss/corruption after recovery: M40 independent backup and reconciliation; evidence Full restore with orphan/missing-object detection |
| PLATFORM-H09 | Alert overload or hidden pending action: Clinical UX lead; prioritized alerts and explicit pending states; evidence Clinician usability and interruption studies |
| PLATFORM-H10 | Post-restore repeated external action: M35/M40 quarantine/reconcile before resuming; evidence Restore older state against newer external ledger |

### Interaction and accessibility gates

| Evidence ID | Required outcome or item |
| --- | --- |
| PLATFORM-UX01 | Scope: Exact screen ID/name, parent module, fields, transitions, tabs/dialogs and owner. Blocks: Missing or substituted screen |
| PLATFORM-UX02 | Contracts: Reviewed field dictionary, OpenAPI bindings, permission matrix, code systems and clinical validations. Blocks: Guessed rule, editable sourced fact, missing authority |
| PLATFORM-UX03 | Visual: Screenshots at registered sizes with approved tokens and no clipping/overlap/distortion. Blocks: Glow, collision, squeezing, illegible text |
| PLATFORM-UX04 | Responsive: 320px reflow, tablet/desktop, portrait/landscape, text scaling, zoom, virtual keyboard. Blocks: Hidden critical action/data, global overflow |
| PLATFORM-UX05 | Accessibility: Automated findings reviewed plus keyboard and assistive-technology checks. Blocks: Unresolved applicable AA failure |
| PLATFORM-UX06 | Localization: English/French strings, real long labels, accent/number/date tests. Blocks: Truncation, untranslated errors, unit corruption |
| PLATFORM-UX07 | Workflow: Normal, cancellation, correction, denied, stale, timeout, retry and offline paths. Blocks: False success, lost draft, repeat external effect |
| PLATFORM-UX08 | Security: Cross-tenant and wrong-patient tests, redacted telemetry, proxy expiry and export control. Blocks: Unauthorized data, stale privilege use |
| PLATFORM-UX09 | Clinical safety: Qualified review of identity, doses, units, alerts, signature, reconciliation and handover. Blocks: Unresolved severe use error |
| PLATFORM-UX10 | Operations: Real API integration, performance under representative data, outage/downtime and recovery checks. Blocks: Mock-only implementation or untested recovery |

### Governed documents and print outputs

| Evidence ID | Required outcome or item |
| --- | --- |
| PLATFORM-P01 | patient identity card |
| PLATFORM-P02 | appointment/preparation slip |
| PLATFORM-P03 | specimen label |
| PLATFORM-P04 | laboratory report |
| PLATFORM-P05 | radiology report |
| PLATFORM-P06 | prescription |
| PLATFORM-P07 | medication administration export |
| PLATFORM-P08 | discharge summary |
| PLATFORM-P09 | referral letter |
| PLATFORM-P10 | invoice |
| PLATFORM-P11 | payment receipt |
| PLATFORM-P12 | consent copy |
| PLATFORM-P13 | operative summary |
| PLATFORM-P14 | transfusion record |
| PLATFORM-P15 | purchase order |
| PLATFORM-P16 | goods receipt |
| PLATFORM-P17 | custody/release record |
| PLATFORM-P18 | audit export manifest |

### Shared workstations

| Screen | Shared action requiring evidence |
| --- | --- |
| G-S01 · Sign in | Authenticate |
| G-S02 · MFA and account recovery | Verify challenge |
| G-S03 · Facility role and shift selection | Enter selected workspace |
| G-S04 · Role home and task hub | Open assigned task |
| G-S05 · Global patient search | Open verified patient context |
| G-S06 · Personal settings and accessibility | Save preferences |
| G-S07 · Session lock and reauthentication | Resume session |
| G-S08 · Access denied and access request | Request authorized review |
| G-S09 · Emergency access request | Activate policy-approved access |
| G-S10 · Connectivity and service interruption | Open available local workflow |
| G-S11 · Help and support | Open support request |
| G-S12 · Not found or retired feature | Return to permitted workspace |

## Platform release evidence

The four acceptance-register commands passed for the 1,903 tracked items. The acceptance validator self-test also passed. A Java 25 pharmacy run passed 68 tests with zero failures or skips, including 13 in ReleaseAuthorityRealM08PgIntegrationTest with real M08 HTTP and two disposable PostgreSQL 18.6 databases, using a controlled issuer. Repository P03 identity tests passed 29 of 29 controlled checks. Facility identity and acceptance still require a site run. [Acceptance policy](../../quality/MODULE_ACCEPTANCE_POLICY.md)

### Commands and limits

| Execution | Observed result | Boundary |
| --- | --- | --- |
| Java 25, `mvn -o -B -ntp test` in pharmacy-core with M08 harness and both databases, following the [cross-service CI lane](../../../.github/workflows/m13-pharmacy-gated-ci.yml) | 68 passed, 0 failed, 0 skipped, including 13 real M08 HTTP integration cases | Disposable PostgreSQL 18.6 and controlled identity. The clinical and pharmacy service sources in the executing checkout were identical to canonical main. |
| Node, six P03 suites for one-use flow state, signature verification, endpoint introspection, reauthorization, workforce grants and revocation | 29 passed, 0 failed or skipped | Cryptographically signed fixtures and controlled authorities. A live site issuer remains outstanding. |
| Python 3.13 on Linux, `python -m unittest discover -s tests -p 'test_m40_*.py'`, with pinned CI dependencies | 78 passed. M40 contract check also matched 36 operations and 19 permissions. | Disposable Linux copy, emulated key/object providers where applicable. Earlier Windows and incomplete-dependency attempts were unsuitable. This run did not perform a target-site recovery drill. |
| Node 26.13.0, `node --test --test-concurrency=4` over the 77 files matching `tests/m[0-9][0-9]_*.test.mjs` in a raw archive of main | 437 recorded, 432 passed, 4 failed, 1 skipped | Two route assertions expect superseded direct login URLs (M32, M34). Two M33 files explicitly require a disposable integration database. The skipped nurse case needs a configured browser. These counts describe this invocation only. |
| M33 `node --test` over `m33_grant_admin_api_postgres.test.mjs` and `m33_screens_postgres.test.mjs`, each with `MEDICURIA_POSTGRES_INTEGRATION=1` on its own disposable PostgreSQL 18.6 instance | Grant administration 9/9 and workforce screens 9/9 passed, zero skipped | Restricted runtime roles and identity schema exercised with synthetic identities. These runs resolve the missing database prerequisite in the broad run. The two login-route assertions and skipped nurse browser case remain distinct. |
| `python tools/verify_module_acceptance.py`, its `--self-test`, `verify_spec_extraction.py`, `verify_acceptance_crosswalk.py` and `refresh_acceptance_status.py --check` | All five invocations passed. The crosswalk reconciled 1,903 entries. | Validates evidence accounting. Every module still awaits independent whole-spec review. |

The 249 domain screen actions and 12 shared actions above are an inventory. Prior installed-build results cover bilingual layout and navigation across 522 visits. A prior form inventory reported 169 forms across 125 components and zero runtime saves from that source-only scan. Separate browser/database proofs exist for the stock and template paths. Earlier observation and imaging editor findings have subsequent controlled regression evidence. Recheck the remaining forms using the authorized actor, persisted receipt, reload and an interrupted request. [Form inventory](evidence/ui-2026-11-29/remaining-form-inventory-afd18041.json) · [Observation and imaging follow-up](FORM_PERSISTENCE_FINDINGS_2026-11-28.json) · [Installed build](evidence/ui-2026-11-29/desktop-preview-runtime.json)

### Independent release dependencies

- **Facility IT and biomedical engineering** supply the PACS, laboratory crossmatch and bedside-device interfaces with provenance, withdrawal and outage behavior. The site must supply its issuer, key custody and approved administrator identities.
- **Product and domain owners** manage formulary and billing tables natively in the EMR. Clinical and finance owners approve the content, tariffs, units, scope and effective dates. These internal connections can proceed while site contracts are pending.
- **Clinical, privacy and security reviewers** sign applicable clinical content, golden scenarios, consent and retention rules, hazard controls and independent findings against a named candidate.
- **Release engineering and hospital operations** run exact-head CI, installation, workload and recovery drills. The deployment manager still requires clean-server bootstrap, fenced failover/failback, full offline installation assets and qualification on its supported profiles. [Implementation status](../../deployment-manager/IMPLEMENTATION_STATUS.json)

## Repair and review sequence

| Work package | Accountable parties | Exit evidence |
| --- | --- | --- |
| 1. Scope and reproduce | Module owner, integration lead and independent reviewer | Pin candidate SHA, preserve previous evidence, replay the named failure and establish which system owns the authoritative record. Assign the finding to a reviewed module PR. |
| 2. Correct the proven defect | Domain engineer with the shared-file owner | A failing example passes after the repair, existing callers retain their behavior, and an unauthorized or uncertain operation cannot commit. The first M10 correction is in [PR 479](https://github.com/Opesware-Technologies/medicuria/pull/479). |
| 3. Prove the complete journey | Clinical operations, engineering and QA | Run each eligible role through the normal UI, current API and restricted database. Verify the receiving service, recovery and denied paths. Attach the run to the matching matrix items. |
| 4. Qualify the site and release candidate | Security, privacy, SRE and facility owners | Reviewed and reconciled interfaces, site identity, keys, signed images, bilingual and accessible workflows, actual device workflows, observed load and measured restore. Resolve failures and rerun at the candidate SHA. |
| 5. Authorize and control rollout | Independent clinical reviewers and the hospital's accountable release authority | Written decision identifies site, module scope, approved version, date, exclusions, rollback triggers and approvers. Continue monitoring and preserve the evidence trail. |

## How a finding closes

Record requirement ID, exact commit, environment and role, command, expected and observed result, immutable artifact and independent reviewer. Use a fresh restricted PostgreSQL role and test the effect through the real client when the workflow requires it. Keep site contracts and independent sign-offs open until the accountable parties provide them. Verify both the reviewed PR and merged release candidate. [Site inputs](../../../deploy/production/REQUIRED_INPUTS.md) · [Recovery runbook](../../../deploy/production/BACKUP_RESTORE_RUNBOOK.md)
