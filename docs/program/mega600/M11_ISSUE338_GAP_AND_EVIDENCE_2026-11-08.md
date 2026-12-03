# M11 laboratory - Issue #338 gap-and-evidence (2026-11-08)

**GATED BUILD, DISABLED BY DEFAULT, NOT FOR MERGE until the Issue #71 independent attribution and written authorization exist.** Engineering evidence on synthetic data only. Nothing here is clinical, security or operational acceptance, and no production-readiness claim is made. Base: `origin/main` 976325009555ca6c219f61a9bc0a1b5d76a06b80. PR and exact head SHA: recorded in the PR body and the worker report (a commit cannot contain its own SHA).

## (a) Requirement -> source -> test -> status (`registers/acceptance/specifications/M11.json`, 36 ids)
Denominators: **verified 0 / partial 28 / blocked 8 / total 36.** "partial" = built dark and engineering-tested on synthetic data; no requirement is "verified" because no independent review, qualified clinical review or hospital-environment evidence exists. Register statuses in `registers/acceptance/modules/M11.json` stay `unverified`.

| Spec ids | Source | Tests | Status |
|---|---|---|---|
| M11-SPEC-LIFECYCLE, M11-UX-WORKFLOW, M11-FLOW-W03 | `V091`, `V092`, `LabOrderService.recompute` (derived order status), DB transition triggers | `LabPgIntegrationTest` (identification/rejection/recollection, worklist, status transitions) | partial |
| M11-UX-PERSONAS | capabilities `lab:*` in `LabKernel.guard` | `LabHttpPgIntegrationTest` (wrong role 403); qualification source = M05 professional-authority registry | partial |
| M11-S01 FIELDS/ACTION | `LabOrderService`, `LabWorkbench` Orders | `LabHttpPgIntegrationTest`, `m11_lab_web.test.mjs` | partial |
| M11-S02 FIELDS/ACTION | `createOrder` (empty catalogue refuses), Request screen | `emptyConfigurationRefusesAndMakerCheckerIsEnforced` | partial |
| M11-S03 FIELDS/ACTION | `collect` (two distinct identifiers + label read-back), Collection screen. "Print label": NOT built (P03 unissuable) | `positiveIdentificationReceiptAndRejectionWithRecollection` | partial (print part blocked) |
| M11-S04 FIELDS/ACTION | `receive`/`reject` (governed reasons, auto recollection specimen) | same + `concurrentSpecimenReceiptHasExactlyOneWinner` | partial |
| M11-S05 FIELDS/ACTION | `worklist`; analyzer column intentionally absent (M36) | `worklistAndOrderQueueReflectTheDerivedStatuses` | partial |
| M11-S06 FIELDS/ACTION | `LabResultService.enter/supersede/submit`, never-infer evaluation | `resultsAreRawUnlessAGovernedPolicyMatchesExactly`, `inboundSubmissionIsIdempotent...` | partial |
| M11-S07 FIELDS/ACTION | `verify`, `V092` SoD CHECK + ledger trigger, report release. Delta/QC reported `NOT_CONFIGURED` | `verificationIsSeparateQualifiedAndEnforcedInTheDatabase`, `concurrentVerification...` | partial |
| M11-S08 FIELDS/ACTION, M11-SAFETY-H05 | `LabCriticalService`, `V093` deferred H05 trigger, timer-governed escalation, outbox `lab.critical.*` for M37 | `criticalResultNotification...`, `aVerifiedCriticalResultCannotCommit...` | partial (M37 delivery is its own module) |
| M11-S09 FIELDS/ACTION | `LabReportService` (immutable reports, amendment lineage, M31 by reference) | `amendmentKeepsTheOriginalAndLinksTheReportLineage` | partial (signature/rendering is M31) |
| M11-ARCH-001 | inbound contract `POST results/submissions` (no device code) | inbound test | partial |
| M11-UX01, UX06, UX07, UX08 | contract `medicuria-m11-laboratory-v1.json`; EN/FR `LabWorkbench`; IDOR/replay/crash/concurrency tests | `test_m11_laboratory_contract.py`, `m11_lab_web.test.mjs`, `LabPgIntegrationTest` | partial |
| M11-PRINT-P03, M11-PRINT-P04 | none (previews only; issuance gate unchanged) | - | blocked (printer validation, approved templates) |
| M11-UX02, UX03, UX04, UX05, UX09, UX10 | none | - | blocked (field dictionary/code systems, screenshots, responsive/AT review, qualified clinical review, real integration/performance evidence) |

## (b) Tests run (exact, local)
Environment: Windows, JDK 25.0.5, PostgreSQL **18.6** (native build, trust auth, disposable DB `w11_lab` created and dropped by this worker), runtime role `medicuria_clinical_runtime` LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS non-owner, all `V0*.sql` then `R0*.sql` applied with an explicit `-d w11_lab`. Docker (container m26-pg) became unavailable mid-session, so the native 18.6 instance was used instead.
* `mvn test -Dtest='Lab*'` on the rebased head: **21 tests, 0 failures, 0 errors, 0 skipped** (LabPgIntegrationTest 14, LabHttpPgIntegrationTest 3, LabModuleGateTest 4); `tools/assert_surefire_ran.py --required tools/pg_required/m11-laboratory.txt`: "all 2 named classes executed with no unexplained skips".
* Full `mvn test` of clinical-core (before rebase and before the timeout removal): **183 tests, 0 failures, 0 skipped**.
* `python -m pytest tests/test_m11_laboratory_contract.py tests/test_pg_skip_inventory.py tests/test_mega600_registers.py`: 29 passed. `node --test tests/m11_lab_web.test.mjs` + 3 existing web suites: 15 passed. `tsc` on the lab files: clean. `tools/verify_module_acceptance.py`, `tools/audit_postgres_migrations.py`: pass.
* Not yet run: exact-head GitHub CI (record in the PR), `tools/refresh_acceptance_status.py --check`, browser/Chromium smoke, screen-reader/a11y audit.

## (d) Dependencies
M01/M04 patient and encounter (patient exists, not MERGED), M05 professional-authority registry (`LAB_RESULT_VERIFIER` grants), M30 terminology (codes are shape-checked only), M31 documents (lineage by reference), M36 analyzer gateway (inbound contract only), M37 delivery/escalation (outbox consumer), integration lead's production OIDC/DB wiring of the handler (none exists: the handler is opt-in like the other clinical-core adapters).

## (e) Blocked vs unblocked
Unblocked (synthetic): everything in section (f). Blocked: label printing, report PDF/signature, analyzer binding, delta/QC checks, panel completeness per analyte (no analyte catalogue), population-stratified reference intervals (one interval per test+analyte+unit), identifier VALUE comparison against M01, production wiring.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY
Requires on the service: `MEDICURIA_M11_ENABLED=true` and `MEDICURIA_M11_AUTHORIZATION_REF=<non-empty reference, 6-256 chars>`; on the BFF the same two variables plus `MEDICURIA_CLINICAL_API_ORIGIN` (https) and a trusted cell; migrations V090-V093 and R090-R093 on a disposable database; capabilities `lab:*` granted to synthetic test users; at least two synthetic users holding a `LAB_RESULT_VERIFIER` grant in `professional_authority_grants`; and **synthetic** governed configuration entered via maker-checker (test, optional intervals/limits, rejection reason, escalation timer) - none is shipped.
Flows: order -> accept -> collect -> receive/reject+recollect -> raw result entry -> verification (two people) -> release -> report amendment lineage; critical notification, acknowledgement and the escalation sweep (event only; the notification stays unacknowledged) against synthetic limits; inbound submission with a synthetic source; EN/FR screens S01-S09 through `/api/lab/proxy`.

## DISABLED / NOT ENABLEABLE
* Anything with real patients or real reference ranges/critical limits/timers: Issue #71 sign-off and a named clinical content owner are missing; the module refuses by default.
* Production exposure of the handler: no production OIDC/DB wiring exists.
* P03 label / P04 report issuance, analyzer ingestion, delta/QC, M37 delivery proof: missing external input or other modules.

## (g) What the independent reviewer must verify
1. Attribution of this source under Issue #71. 2. Bound inclusivity (strictly below lower / above upper is outside or critical). 3. Verification SoD and qualification rule (`V092`) fits the hospital's authorisation model. 4. H05: deferred trigger, no-timer behaviour (never escalates, never timeout-closes), recipient rule, read-back requirement; that no path lets elapsed time acknowledge or close a critical notification (timers only emit escalation events while it is unacknowledged). 5. Audit chain and `authorization_ref` recording. 6. RLS policies/column grants in R090-R093 and absence of DELETE. 7. Payloads carry ids only. 8. One live interval per key is adequate. 9. Open clinical-content dependencies listed in the PR body.

## Approved panel revisions and report release, 29 November 2026

The laboratory configuration API accepts `requiredAnalytes` when proposing a TEST. A proposal must list one to fifty distinct analyte codes. The existing independent reviewer activates the proposal. Both single-analyte tests and multi-analyte panels use this process. An order item pins the exact reviewed TEST revision. A later catalogue change applies to subsequent orders.

Install clinical migration V143 and scoped grant R143 before starting this service version. The migration ships empty. The laboratory must supply its own approved definitions through the existing proposal and review endpoints. Previously stored TEST revisions have unknown membership. New orders cannot select those versions, and pending orders pinned to them cannot generate a first report. A laboratory supervisor must reconcile those pending orders under local policy. Results can still be entered, verified and amended on them, and a report that was already released can still be amended.

Result entry validates membership and specimen type. M11-S06 offers the pinned analytes. M11-S07 lists each required analyte and those still awaiting verification. Report release and amendment check the pinned catalogue in the database. The laboratory release authority must qualify the site catalogue and open orders before enabling M11 under Issue #71.

## Review repairs, 2 December 2026

Each fault below was reproduced on PostgreSQL 18.6 with the restricted runtime role before the repair (nine failing tests) and passes after it. The defaults follow published practice so that laboratory staff can test complete behaviour. They are engineering defaults, not clinical approval: the site laboratory director confirms or changes them in the Issue #71 review.

| Fault | Behaviour now | Basis |
| --- | --- | --- |
| A wrong result released before V143 could not be corrected | An unknown panel never blocks entry, amendment or report amendment. It still blocks a first release, and new order items must pin a defined panel (database guard) | ISO 15189 amended reports |
| An empty patient list meant every patient | An empty list means no patient. Facility-wide work needs the separate capability `lab:facility` in addition to the capability of the action | `PatientCareScopePort`, least privilege |
| The patient filter hid critical alerts | The recipient always sees the alert. After a recorded escalation, every holder of `lab:critical_ack` sees it and can acknowledge it. A merged identity does not block acknowledgement | Hazard H05, ISO 15189 critical results |
| Two verified values could exist for one analyte | Exactly one current verified value per ordered analyte, enforced in the database. A pending amendment is returned and amended again, not superseded | FHIR R4 Observation amended status |
| An order with two specimen types could not be completed | The order walks every legal status. The bench list shows each received specimen while another is awaited | ISO 15189 turnaround and traceability |
| Cancel, attempt and acknowledge had no patient check | All three check the scope above | Least privilege |
| An unmeasurable analyte blocked the whole report | `valueKind: NOT_PERFORMED` with a reason code, verified by a second person | FHIR R4 Observation.dataAbsentReason |
| Release, amendment and verification could deadlock | Every command takes the order's panel lock first | |

**Before enabling M11:** grant `lab:facility` to bench staff, verifiers and the analyzer gateway principal. Without it they see only patients in their own care list. The synthetic personas keep their current patient lists and were not changed.

**Not included:** a preliminary report document. Verified results are readable individually before the final report, and critical results notify at verification.

The change to V143 was made before that migration was merged or released. A database that already applied an earlier draft of V143 must be rebuilt.

## 2026-12-03: reports and critical alerts reach M37
`LabNotificationRelay` hands M11 outbox events to M37's MESSAGE workflow. It reuses the fenced outbox dispatcher of the bed projection and the M37 message path of M06 and M14.

| Event | Recipient | Template |
| --- | --- | --- |
| `lab.report.released` | ordering clinician | `M11_REPORT_RELEASED` |
| `lab.report.amended` | ordering clinician | `M11_REPORT_AMENDED` |
| `lab.critical.created` | recipient of the alert | `M11_CRITICAL_RESULT` |
| `lab.critical.escalated` | `role:<escalation role>` | `M11_CRITICAL_ESCALATED` |
| `lab.critical.attempted`, `lab.critical.acknowledged` | nobody | none |

* A message carries a fixed title and record identifiers. It has no patient, test, value or interpretation.
* The outbox event id is the M37 command id, so a repeat finds the same message.
* An amendment waits until the earlier report of the same order is handed over, so the newest message is the newest report.
* An M37 outage keeps the event pending with `last_error_class` `M37_UNAVAILABLE` and an ERROR log line. It is never dead-lettered for that. A refusal by M37 is dead-lettered after 10 attempts.
* The relay uses the restricted outbox dispatcher role. That role cannot read a laboratory table.

Settings: `MEDICURIA_OUTBOX_DB_*` and `MEDICURIA_M11_ALERTS_` + `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID`, `TOKEN_DIR`. The service token carries `m37:create` only, one file per facility. When a setting is missing or invalid, startup warns, nothing is claimed and the events stay pending.

Limits:
* An escalation names a role, not a person, so it is in nobody's personal inbox. Every holder of `lab:critical_ack` sees the escalated alert on M11-S08.
* Acknowledging an M37 message does not acknowledge the critical result. M11 stays the record of that.
* M37 sends a message only after the hospital registers and activates the four templates. The personal inbox shows it before that.
* The production chart mounts these settings and tokens when `laboratoryAlerts` is enabled, off by default (`deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`). Rendering is tested; no cluster has run it. The synthetic stack definition now has an issuer client for the relay; it was not run with new images.
* The relay journeys use an in-memory M37 with the published answer shapes. `contracts/m11-alerts-m37.json` ties both services to the same message. No live M11 to M37 run exists.

Standards used as the default: transactional outbox with at-least-once delivery and an idempotent receiver, ISO 15189 (amended reports and critical results), and data minimisation (GDPR Article 5). Tests: `LabNotificationRelayPgIntegrationTest`, `ServiceReaderTest`, `M11AlertContractTest`.

### First start and role profiles (decisions 12 and 24, 3 December 2026)

* The first start of the relay in a facility handles the backlog as described in `deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md` (V185). No unacknowledged critical result is dropped.
* `services/identity/db/hospital_role_profiles_v1.sql` adds role profiles per facility. M33-S03 installs ten standard ones and edits them. `lab:facility` is only in the facility-wide technician and verifier profiles, `medication:facility` only in the pharmacist profile, `m37:inbox` and the operations audience only in the doctor and medication nurse profiles. A profile grants nothing; a second person approves the permissions. Basis: NIST RBAC (INCITS 359), least privilege and separation of duty.
* An administration profile with a clinical permission is refused by the database.
* M33 grants feed the operations services. clinical-core still reads its own staff roster, so the hospital identity administrator gives the same permissions there.
* Limit: the four M37 templates, coverage and escalation stay inactive until clinical leads approve them.
