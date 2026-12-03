# M06 observations, vitals and longitudinal measurements - Issue #338 gap and evidence (2026-11-08)

Worker W6, module M06 (clinical-core). **Engineering evidence only, author-run, synthetic data only.** Nothing here is a clinical, security, production or hospital acceptance, no independent review has happened, and no browser lane was run. No real patient data was used and the Opesware VPS was not accessed.

* Base: `origin/main` 976325009555ca6c219f61a9bc0a1b5d76a06b80 (verified unchanged at push time).
* PR: recorded in the PR body together with the exact head SHA (a document cannot contain the SHA of the commit that contains it). Branch `w6/m06-issue338`.
* Spec: `registers/acceptance/specifications/M06.json` (24 extracted requirements), module ledger `registers/acceptance/modules/M06.json` (no status moved: every item stays `unverified` because the acceptance validator requires an independent reviewer, an HTTPS artifact and a recorded commit that this author-run work cannot supply), checkpoint register `registers/mega600/M06.json` (30 checkpoints, 14 verified / 15 partial / 1 unverified, unchanged counts).

## (0) Recovered, not rebuilt

Everything below already existed on main and was reused unchanged: the 18 `ObservationActions` operations and the encrypted `ClinicalCaseCore` aggregate (V020-V022, R002); typed provenance; `ObservationAdmissionGuard`, `ObservationGovernanceJdbc`, V050/R050 (policy store with maker-checker and quarantine store); `ObservationGovernanceHttpHandler` (#235); capture, queue and policy-review screens and strict BFF routes (#275); read BFF, trend chart and lineage reads; the governance OpenAPI contract and parity tests; the M06 CI workflow. Following the `NoteActions` precedent, a check of `ObservationActions` found these backend operations with no BFF route or screen: verify, reject, request recheck, capture correction, verify correction, invalidate and add metadata. Only those were exposed; no new backend operation was invented.

## (a) Requirement -> source -> test -> status

Status vocabulary (author-assessed, not the acceptance validator's): **verified** = the requirement text is met by code that I ran tests against; **partial** = built but not fully exercised, or part of the text has no source; **blocked** = needs something outside this PR (named). Denominator 24.

| Requirement | Source paths | Test paths | Status | Note |
|---|---|---|---|---|
| M06-SPEC-LIFECYCLE captured -> verified -> corrected; invalidated; units/time/source retained | `longitudinal/ObservationActions.java`, `ClinicalCaseCore.java`, `LongitudinalJdbcPersistence.java` | `ObservationPgIntegrationTest` (8), `ObservationSourceTypingPgIntegrationTest` (4), `ObservationAdmissionTest` (14) | verified | units are free text (no UCUM, see seams) |
| M06-UX-PERSONAS nurse; clinician; verified device reviewer | capability checks `observation.write/verify/invalidate/read` in `ObservationActions` and the BFF | `tests/m06_lifecycle_web.test.mjs`, `ObservationReentryPgIntegrationTest` (wrong role) | partial | no distinct "verified device reviewer" role or roster exists; role mapping is deployer configuration (P03) |
| M06-UX-WORKFLOW capture + provenance, verify then publish; suspect values reviewed; corrections keep originals | capture, verify, quarantine, release, **re-entry (new)**, correction in the files above and `ObservationReentryService.java` | `ObservationReentryPgIntegrationTest` (5), `ObservationPgIntegrationTest` | partial | there is no "publish" step or downstream publication contract in this module |
| M06-S01-FIELDS type, value, unit, time, method, source, patient, encounter | `components/observations/ObservationCapture.tsx`, `lib/longitudinal-observation-commands.mjs` | `tests/m06_governance_web.test.mjs` (8) | partial | fields present; no browser run; no live backend |
| M06-S01-ACTION Record observation | same + `/observation-commands` route | same | partial | capture BFF is fail-closed `503 cell_not_integrated` until a trusted cell exists |
| M06-S02-FIELDS unverified values, source, unit mismatch, plausibility flags | `LongitudinalReadWorkspace.tsx` (status per code), `ObservationGovernance.tsx` `QuarantineQueue` (reason such as `IMPLAUSIBLE_VALUE`, `STALE_MEASUREMENT`) | `m06_governance_web`, `ObservationGovernanceHttpPgIntegrationTest` (5) | partial | no source type or "unit mismatch" column in the read model; unit mismatch needs M30 |
| M06-S02-ACTION Review measurement | `QuarantineQueue` Release/Discard and **Re-enter (new)**, `ObservationGovernanceJdbc.resolve`, `/quarantine/{id}/resolve` and **`/reenter` (new)** | `ObservationGovernancePgIntegrationTest` (7), `ObservationReentryPgIntegrationTest` (5), `tests/m06_lifecycle_web.test.mjs` (6) | partial | no browser run |
| M06-S03-FIELDS raw and normalized value, device association, source time, reviewer | `ObservationLifecycle.tsx` (recorded value, unit, time, status, lineage) | `m06_lifecycle_web` | partial | the backend read model (`ObservationView`) exposes no normalized value, device, source type or verifier; extending it changes the shared restricted contract and was not done |
| M06-S03-ACTION Verify observation | **`ObservationVerification` (new)**, `lib/longitudinal-observation-lifecycle.mjs`, `/observation-lifecycle` route | `m06_lifecycle_web` (allow-list parity with Java, capability gates), `ObservationPgIntegrationTest` (independent verifier, self-verification refused) | partial | UI -> PG path not run end to end (no composition root) |
| M06-S04-FIELDS values, units, reference intervals, gaps, corrections, time range | `VitalsTrendChart.tsx`, `lib/observations/vitals-trend.ts`, lineage | `tests/m06_vitals_trend.test.mjs` (7), `longitudinal_read_integration` (12) | partial | **no reference interval is displayed on purpose** (needs governed REFERENCE_RANGE content and a clinician-approved display decision); gaps are not computed |
| M06-S04-ACTION Inspect selected measurement | `LongitudinalReadWorkspace.tsx` lineage read | `longitudinal_read_integration` | partial | no browser run |
| M06-S05-FIELDS original value, corrected value, reason, verification | **`ObservationCorrection` (new)**: original from lineage read, corrected value, reason stored as the `correction-reason` metadata of the new observation, verify-correction form | `m06_lifecycle_web` | partial | the corrected value is numeric only (the existing `capture_correction` always captures `numeric`) |
| M06-S05-ACTION Submit correction | `ObservationCorrection`: `capture_correction`, `add_metadata`, `attach_source`, `request_verification` in order | `m06_lifecycle_web`; backend sequence in `ObservationPgIntegrationTest` | partial | a failure after step 1 is reported as partial and leaves the correction unverified |
| M06-UX01 scope | screens mounted on the existing canonical routes only (`[screenId]/page.tsx`), no duplicate route | `m06_lifecycle_web` last test | partial | tabs/dialogs not reviewed |
| M06-UX02 contracts | `contracts/openapi/medicuria-m06-observation-governance-v1.json` (re-entry path added), restricted M04-M06 contract | `tests/test_m06_governance_contract.py`, `test_longitudinal_contract.py`, `test_m040506_route_parity.py` (18 tests) | partial | no reviewed field dictionary, permission matrix or code systems; the lifecycle BFF is web-only and has no OpenAPI document |
| M06-UX03 visual | none | none | blocked | needs the browser lane and approved tokens; not run |
| M06-UX04 responsive | `observation-governance.css` (wraps, `min-width` free tables in a scroll container) | none | blocked | no 320 px run; owner: web reviewer / `real-clinical-screens.yml` |
| M06-UX05 accessibility | labelled controls, `role=status` `aria-live=polite`, keyboard-only forms, distinct status attribute so the existing browser locators stay unambiguous | static assertions in `m06_lifecycle_web` / `m06_governance_web` | partial | no axe or assistive-technology run |
| M06-UX06 localization | EN/FR dictionaries in every new component | static assertion for the toggle only | partial | no long-label, accent or date tests |
| M06-UX07 workflow normal/cancel/correction/denied/stale/timeout/retry/offline | denied, stale revision, replay, retry, concurrency, discard, tamper: `ObservationReentryPgIntegrationTest`; stale/denied UI phases | PG tests above | partial | no offline or timeout path |
| M06-UX08 security cross-tenant, wrong patient, telemetry, proxy expiry, export | cross-facility (RLS), unassigned patient, forged `X-Facility-Id`, extra body field, wrong role, IDOR on quarantine ids | `ObservationReentryPgIntegrationTest`, `ObservationGovernanceHttpPgIntegrationTest` | partial | telemetry redaction, proxy expiry and export control not tested |
| M06-UX09 clinical safety | none | none | blocked | needs qualified clinical review (not available to this worker) |
| M06-UX10 operations | `LongitudinalClinicalWiring` overload | none | blocked | needs the production composition root (issue #217) and representative-data performance/outage tests |
| M06-ARCH-001 named writers; adapters never write safety tables | `ObservationActions` is the only observation writer; the new re-entry goes through `LongitudinalAuthenticatedGateway.reenterReleased` (same authorization, same aggregate) | `ObservationAdmissionTest.reenterReleasedOnlyAcceptsCapturesWithTheNormalWriteAuthority` | partial | M36 aggregation/freshness metadata publication is another module |

**Summary: 1 verified, 19 partial, 4 blocked (total 24).** Screen-level rows are partial because no row of the UI -> BFF -> handler -> PostgreSQL chain has run together: that needs the composition root listed in (d). The numbers say how much of the text is built and exercised, not that anything is accepted.

## (b) Commands and real results

Environment: Windows 10 Pro, JDK 25.0.5+8, Maven 3.9.16, Node 26, PostgreSQL 18.6 in Docker container `m26-pg`, database `w6_338` (fresh; V001-V054 then R001-R054 applied in CI order with `ON_ERROR_STOP`), tests connect as `medicuria_clinical_runtime` (LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS, non-owner, FORCE RLS tables). Env vars as in `.github/workflows/m06-observations-ci.yml`.

| Command | Result |
|---|---|
| `mvn -B -ntp test` in `services/clinical-core` (all classes) | **168 tests, 0 failures, 0 errors, 0 skipped**, BUILD SUCCESS |
| `python tools/assert_surefire_ran.py services/clinical-core/target/surefire-reports --required tools/pg_required/clinical-core.txt --allow tools/pg_skip_allowlist.txt` | all 26 named classes executed, no unexplained skips |
| M06 classes in that run | `ObservationPgIntegrationTest` 8, `ObservationSourceTypingPgIntegrationTest` 4, `ObservationAdmissionTest` 14 (12 existing + 2 new), `ObservationGovernancePgIntegrationTest` 7, `ObservationGovernanceHttpPgIntegrationTest` 5, **`ObservationReentryPgIntegrationTest` 5 (new)** |
| `node --test tests/m06_lifecycle_web.test.mjs tests/m06_governance_web.test.mjs tests/m06_vitals_trend.test.mjs tests/longitudinal_read_integration.test.mjs` | 6 + 8 + 7 + 12 = **33 pass, 0 fail** |
| `python -m unittest tests.test_longitudinal_contract tests.test_m040506_route_parity tests.test_m06_governance_contract` | 18 pass |
| `python -m pytest -q tests/test_pg_skip_inventory.py tests/test_assert_surefire_ran.py tests/test_mega600_registers.py` | 21 pass |
| `tsc` over the changed components and routes (scratch config using `C:\medicuria\webcheck`) | clean except the unrelated missing `lucide-react` stub |
| `python tools/audit_postgres_migrations.py` | passed, no issues (static) |
| `tools/verify_module_acceptance.py`, `tools/refresh_acceptance_status.py --check`, `tools/check_acceptance_pr_updates.py origin/main` | see the PR body for the exact-head output |

Negative proof for the clock fix: with the one-line change to `LongitudinalHttpHandler` reverted, `commandsThroughTheHttpHandlerSurviveANanosecondClock` fails on the second command with `404 not_found` (the ledger raises `clinical evidence integrity mismatch`); with the change it passes.

Not run: the Playwright/Chromium lanes (`real-clinical-screens.yml`, `ops001_browser_smoke.cjs`), Next build, EN/FR visual checks, printables. `tests/migration_checksum_gate_test.py` and `tests/migration_inventory_gate_test.py` fail on origin/main as well (legacy gap check `migration version gap`, not part of any workflow) and are unaffected by this PR.

## What this PR adds

1. **Release / re-entry path for quarantined measurements.** V054 adds `reentered_by/reentered_at` (set once, only on a RELEASED row; owner role and runtime role cannot edit content or resolution; deleting is refused); R054 grants the single column update and the `observation.quarantine_reentered` outbox event. `ObservationGovernanceJdbc.releasedForReentry` opens the sealed payload (JSON, digest re-checked, tamper fails closed), `markReentered`, `listReleased`. `ObservationReentryService` records the measurement under its ORIGINAL command id (so retries and races replay instead of duplicating) with the staleness and plausibility holds not re-applied, but terminology, device and critical-result escalation still applied; then marks it re-entered. The browser supplies only `{expectedRevision}`: patient, encounter, value and scope come from the sealed quarantine row and the verified identity. The re-entered observation is an ordinary unverified capture authored by the person re-entering; it still needs independent verification.
2. **Verification and correction write UIs** on the existing M06-S03 and M06-S05 routes, over a new strict `/observation-lifecycle` BFF whose allow-list is a parity-tested subset of `ObservationActions` (verify, reject, request recheck, capture correction, add `correction-reason` metadata, attach `MANUAL_ENTRY` source, request verification, verify correction, invalidate).
3. **S02 queue** now lists released items and offers Re-enter.
4. `LongitudinalClinicalWiring` overload accepting the guard, quarantine sink and escalation port; creates nothing implicitly.
5. **Shared-code finding fixed:** `LongitudinalHttpHandler` passed nanosecond clock instants to a ledger that compares them with PostgreSQL microsecond timestamps; the second command on any encounter failed. Now ticked to the microsecond.

## (c) Shared-file leases (minimal hunks)

`apps/web/app/workforce/clinical/[screenId]/page.tsx` (one import line and the M06-S02/S03/S05 branch), `apps/web/app/workforce/clinical/LongitudinalReadWorkspace.tsx` (two explanatory strings for M06-S03/S05 that said verification/correction were disabled), `services/clinical-core/.../LongitudinalHttpHandler.java` (clock tick), `LongitudinalAuthenticatedGateway.java` (`reenterReleased`, private overload), `LongitudinalClinicalWiring.java` (overload), `tools/pg_required/clinical-core.txt` (new class name), `.github/workflows/m06-observations-ci.yml` (paths and the node test list), `contracts/openapi/medicuria-m06-observation-governance-v1.json` (re-entry path, `state` query). Migration numbers V054/R054: the collision scan found open PR #340 using V051-V053/R051-R053, so V054 is the next free number in the M06 range.

## (d) Dependencies and seams (owned by others; documented, not built)

* **M30 terminology**: `ObservationPorts.TerminologySource` has no adapter, so codes and units are not validated; units are free text.
* **M36 device registry** (Issue #71 gated): `DeviceSourceRegistry` has no adapter; `DEVICE_VERIFIED` is staff attestation plus an attached device string, not a registry fact.
* **M37 critical-result escalation**: `CriticalResultEscalation` defaults to `UnavailableEscalation`, so any active CRITICAL policy makes a breaching capture fail closed (never recorded un-escalated). No adapter, recipient or acknowledgement workflow exists.
* **M32 consent / redaction**: only the `consentOrLegalBasisVerified` flag of the signed-off evidence is enforced by the gateway; M06-specific redaction is not implemented. `MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE=1` adds the audited disclosure check on the BFF.
* **M03 triage hand-over** contract and **M04 composition root** (OIDC verifier, key custody, roster/evidence source): not in the repository (see `M04_PRODUCTION_WIRING_BLOCKER_2026-11-08.md`); the PG tests wire synthetic stand-ins inside the test class only.
* **Policy values** are governed configuration: nothing in production code or migrations seeds a threshold; the bounds in the tests (`0`-`300`, `200`, code `synthetic-code`) exist only in those tests and mean nothing clinically.

## (e) Blocked vs unblocked workflows

Unblocked and exercised on PostgreSQL (engineering level): policy propose/activate/retire with maker-checker; capture, verification, rejection, correction lineage, invalidation (domain tests); quarantine on stale/implausible values; second-person release/discard; one-time re-entry; critical escalation fail-closed; cross-facility and wrong-role refusals; concurrent re-entry.

Blocked: every browser-to-database path (no composition root), UCUM/terminology validation, device registry checks, real escalation, reference-interval display, normalized value and device association in the read model, printables, clinical review, browser/accessibility/responsive runs.

## (f) SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

All of these additionally need the same prerequisite set, which this PR does not create: a deployer-supplied composition root running `LongitudinalClinicalWiring.jdbcHandler(...)` (synthetic OIDC verifier, synthetic tenant key resolver, evidence source with consent flags) and a mounted `ObservationGovernanceHttpHandler` constructed with the 4-argument form plus `ObservationReentryService`; a provisioned planned encounter (`LongitudinalJdbcProvisioning`) for a patient present in `patient_master_index`; the web BFF environment `MEDICURIA_TRUSTED_CELL_ORIGIN` (https cell origin), `MEDICURIA_STAFF_COOKIE_KEY`, `MEDICURIA_WEB_PUBLIC_ORIGIN`; the database roles and migrations V001-V054 / R001-R054 applied as the workflow does. Optional hardening flags that exist: `MEDICURIA_REQUIRE_CLINICAL_SAME_ORIGIN=1`, `MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION=1`, `MEDICURIA_REQUIRE_UPSTREAM_NO_STORE=1`, `MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE=1`, `MEDICURIA_RUNTIME_MODE=staging`.

| Flow | Extra capabilities (staff session) | Extra configuration |
|---|---|---|
| Observation capture (M06-S01) and read/trend (S02, S04) | `patient:view`, `observation.write`, `observation.read` | none; guard may stay `unconfigured()` |
| Verify / reject / recheck (M06-S03) | `observation.write`, `observation.verify` (a second person, never the author) | none |
| Correction, verify correction, invalidate (M06-S05) | `observation.write`, `observation.verify`, `observation.invalidate` | none |
| Policy propose and review (M06-S03 panel) with synthetic bounds | `observation:policy_propose` for the proposer, `observation:policy_review` for a different person | governance handler mounted; labelled synthetic source references only |
| Quarantine, release, discard, re-entry (M06-S02) | `observation.write`+`observation:quarantine_read`; `observation:quarantine_resolve` (different person than the quarantiner); `observation:quarantine_reenter` | guard built with `ObservationGovernanceJdbc` as `PolicySource`; sink = same class; a synthetic `seal`/`open` pair (never a production key); no CRITICAL policy unless a test-only escalation stub is wired and labelled as such |

## DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| Any browser flow against a real backend today | missing production wiring (composition root, issue #217; no OIDC verifier, key custody or roster in the repo) |
| Critical-result escalation to people | missing external input: M37 adapter, clinician-reviewed CRITICAL policy content and acknowledgement workflow |
| Code/unit validation (UCUM) | missing external input: M30 terminology adapter; units stay free text |
| Device-registry checks and device ingestion | M36 is Issue #71 gated; no adapter |
| Reference-interval display, reference-range based flags | missing configuration: governed REFERENCE_RANGE content and a clinical display decision |
| Default or pre-loaded policies, paediatric/population rules | clinical content; deliberately not shipped |
| Printables for M06 | not rendered in this PR |
| Real patient data, the Opesware VPS, production or clinical use | out of scope and not authorized |

## (g) What the independent reviewer must verify

1. Re-run the full `services/clinical-core` suite on a fresh PostgreSQL 18.6 with the restricted role and confirm 168 tests, 0 skipped, plus the named-class guard.
2. Confirm V054 only adds columns, constraints, an index and a replacement trigger function, and that R054 grants nothing beyond `UPDATE (reentered_by, reentered_at)` and one outbox event type; try to set `reentered_*` on a QUARANTINED, DISCARDED or already re-entered row, and to edit any content column, as owner and as runtime role.
3. Read `LongitudinalAuthenticatedGateway.reenterReleased` and `ObservationAdmissionGuard.evaluate(..., reviewedRelease)`: only the staleness and plausibility holds are skipped; terminology, device and critical handling remain; the command time must be the server time; capture operations only.
4. Confirm the re-entry request carries no value, patient, encounter or scope, and that a different facility or unassigned patient gets 404 (test `releasedMeasurementIsRecordedOnceUnderItsOriginalCommand...`).
5. Check that the lifecycle BFF allow-list matches `ObservationActions` argument lists and the capability each operation needs, that `correction-reason` is the only free metadata key, and that the capture route still cannot verify or invalidate.
6. Judge whether recording a released measurement under the original command id with the author being the re-entering person (not the quarantiner, not the releaser) is the right authorship model for the hospital's governance, and whether releasing should additionally require a clinician-level capability.
7. Run the browser lanes (S02, S03, S05) against a synthetic composition root; check 320 px, EN/FR and keyboard operation; none of this was run here.
8. Review the claim "no threshold anywhere" (`m06_governance_web`, `m06_lifecycle_web` static checks, V050/V054 contain no seed row).
9. Decide whether the shared `LongitudinalHttpHandler` clock change belongs in this PR or in the integration lead's.

## (h) Governed sources, 3 December 2026

This section replaces the statements in (d), (e) and "DISABLED" that say no M30, M36 or M37 adapter exists. Everything below is off until it is configured, and stays subject to Issue #71 review.

| Source | Settings prefix | Service permissions | Not configured | Configured but invalid, unreachable or unreviewed |
|---|---|---|---|---|
| M30 codes and units | `MEDICURIA_M06_CONTENT_` (also `PACKAGE_KEY`) | `m30:activation_read`, `m30:package_read` | capture works as before, codes are not checked | every capture is refused (`terminology_unavailable`) |
| M36 device provenance | `MEDICURIA_M06_DEVICES_` | `m36:read` | `DEVICE_VERIFIED` is refused, manual sources work | `attach_device` and `DEVICE_VERIFIED` are refused (`device_registry_unavailable`), manual sources work |
| M37 critical alerts | `MEDICURIA_M06_ALERTS_` | `m37:create` | a value outside a reviewed CRITICAL limit is refused | the same (`critical_escalation_unavailable`) |

Each prefix takes `ORIGIN`, `ISSUER`, `AUDIENCE`, `SERVICE_ACTOR_ID` and `TOKEN_DIR`. `TOKEN_DIR` holds one short-lived `{facilityId}.jwt` per facility. Startup prints a warning for every source that is absent or invalid. The production chart passes them as `observationContent`, `observationDevices` and `observationAlerts`, off by default (`deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`). Rendering is tested; no cluster has run it.

* **Terminology.** The active, doubly reviewed M30 rule package lists `codeRefs` such as `{"kind":"OBSERVATION_CODE","system":"http://loinc.org","code":"...","units":["..."]}`. Units are UCUM text inside the reviewed definition, because M30 concept codes cannot hold `/` or `[`. Matching is exact. A code listed under two systems is ambiguous and refused. The package version that answered is kept with the measurement.
* **Device.** The reference is `m36:{deviceId}`. `attach_source`, `request_verification`, `verify` and `verify_correction` each need an ACTIVE device of an APPROVED model, an APPROVED mapping to the exact code and unit (decided by someone other than the proposer), and the device's one open association, verified by someone other than its creator, for this patient and begun before the measurement. An association that has ended fails every later step, so a reassigned device never gains verified provenance. The M36 records are kept per step. This does not prove that a typed number equals the device display; the second person does that.
* **Critical alert.** M06 creates one M37 `MESSAGE` (template `M06_CRITICAL_OBSERVATION`) for the encounter's responsible clinician. It carries identifiers only. M37 owns delivery, acknowledgement and escalation across shifts. The M37 command id is derived from the observation, recipient and reviewed limit, so a retry finds the same alert. The value is recorded only after M37 confirms the alert. Without a responsible clinician the value is refused (`receiving_clinician_required`).
* **No lock across the network.** The gateway first rehearses the command in its own transaction and stores nothing, then asks the sources, then runs the real command, which fails if the record's revision changed.
* **Known limits.** If another person changes the record between the confirmed alert and the write, the alert exists while the value is not recorded until the user submits again. M36 unit text cannot hold `[`, so `mm[Hg]` cannot be mapped today (M36 owner). M11's critical results keep their own ledger; nothing delivers them to M37 yet (M11 owner).
* **Proof.** `ObservationSourcesPgIntegrationTest` and `ObservationSourcesTest` (clinical-core), `ServiceReaderTest`, `M06CriticalAlertContractTest` (operations-core) and `tests/m06_governance_web.test.mjs`. The peers are in-memory stand-ins with the published JSON shapes; a run against live M30, M36 and M37 services and the browser lanes were not executed.

No migration was needed: the evidence is kept in the encrypted case record.

No statement here is a production, clinical or security certification.

## Owner decisions 22 and 21 (3 December 2026): a valid measurement is never lost

This section replaces, in the section above, every statement that a capture is refused when M30 or M37 does not answer, or when the encounter names no responsible clinician. Nothing here is clinical approval, and Issue #71 stays open.

| Situation | Now |
| --- | --- |
| Value outside a reviewed critical limit | Stored, with its alert and the outbox event in the same transaction (V160, R160). If one of them fails, none is stored |
| M30 or the reviewed policy store does not answer | Stored with interpretation `UNAVAILABLE` and a local alert. Reviewed limits that can still be read are still applied |
| No critical limit is active for the code | Stored as `NOT_EVALUATED` |
| Inside the reviewed limit | Stored as `NO_CRITICAL_LIMIT_BREACHED`, shown as "this does not mean normal" |
| No responsible clinician on the encounter | The alert belongs to the on-duty team from the start (`M06_ON_DUTY_TEAM`) |
| M37 does not accept the message | "Nobody alerted yet". The relay tries again without a limit, because giving up would hide the alert |
| Unknown code or unit, quarantine, device claim | Unchanged: still refused or held |

**Resolution.** Acknowledgement and documented action are separate commands with separate permissions. The alert is resolved only when both exist. The person who recorded the value cannot acknowledge it. M37's acceptance of a message is shown as such and is never an acknowledgement. The database trigger enforces the same rules.

**Choices and their basis.**

* The recorder cannot acknowledge: segregation of duties, as for verification in this module.
* Read-back and closed-loop handling of critical results follow the usual practice of ISO 15189 and the Joint Commission goal on critical results. No time limit for acknowledgement is set, because that is a hospital decision.
* Action codes are administrative labels (patient assessed, measurement repeated, care changed, senior review requested, entered in error). The clinical detail belongs in the note that `noteId` names.
* The worklist is facility-wide for staff who hold `observation:alert_read`, so that an alert without a named clinician is visible to whoever is on duty.
* Decision 21: the M36 answer behind a device claim must be at most 5 seconds old immediately before the commit (`EvidenceFreshness`). This is an engineering bound. A measurement itself is never refused for the age of a peer's answer. The 30-second scanner association age is a synthetic engineering baseline only and is not set here.

**Facility settings (V162, R162).** An administrator with `observation:settings_manage` edits them on M06-S03. Each save is a new append-only version with an audit row, and the next use applies it without a restart. No row means the defaults.

| Key | Default | Bounds |
| --- | --- | --- |
| `onDutyRole` (M37 role that receives unassigned and repeated alerts) | `M06_ON_DUTY_TEAM` | role key |
| `alertTemplate` (M37 template) | `M06_CRITICAL_OBSERVATION` | template key |
| `reminderMinutes` (an unresolved alert that M37 accepted is sent again to the on-duty team) | 15 | 1 to 240 |
| `retryMaxSeconds` (longest wait between delivery attempts) | 120 | 10 to 900 |
| `scanMaxAgeSeconds` (M09 bedside scan) | empty: deployment value | 10 to 900 |

The defaults are engineering starting values, not clinical standards. The hospital must set its own before use. The reminder is one durable outbox event per critical alert, checked at least every 60 seconds. It ends when the alert is resolved. The 5-second evidence bound, the 500 ms lock budget and the second-person rules are safety ceilings and are not settings.

**Screens.** `AlertWorklist` is a panel on the existing M06-S02. M06-S01 shows the interpretation and the alert state after a capture, and says so when either cannot be read. The lineage and timeline tables show the interpretation.

**Not done here.** The M37 template `M06_CRITICAL_OBSERVATION` and the recipients of `M06_ON_DUTY_TEAM` are hospital content that goes through M37's own approval; no template text is invented. The three M06 service identities are described in `deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md`; their automatic provisioning belongs to the provisioning work.

**Proof.** `ObservationSourcesPgIntegrationTest`, `ObservationSourcesTest`, `ObservationAdmissionTest`, `ObservationReentryPgIntegrationTest`, `tests/m06_governance_web.test.mjs`, `tests/m06_read_model_fields_web.test.mjs`, `tests/test_m06_governance_contract.py` and `deploy/production/tests/clinical_optional_connections.py`.
