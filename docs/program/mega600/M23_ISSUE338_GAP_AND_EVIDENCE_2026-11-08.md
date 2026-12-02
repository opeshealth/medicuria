# M23 Assets, biomedical maintenance and facilities: Issue #338 gap and evidence (2026-11-08)

Engineering evidence only, synthetic data only. No clinical, biomedical-engineering, security, operational or production acceptance is claimed, and nothing here is "ready". Nothing in M23 is Issue #71 gated: it holds no clinical content (no doses, orders, results, patient data).

* Started from origin/main `976325009555ca6c219f61a9bc0a1b5d76a06b80`. The PR head SHA is reported in the PR and the worker report (not repeated here to avoid a self-referential commit).
* Worker 9, module M23, branch `w9/m23-issue338`. Spec: `registers/acceptance/specifications/M23.json` (23 requirement ids). No migration is added (see section 2).

## 1. What was recovered (not rebuilt)

| Area | Merged source | Evidence |
|---|---|---|
| Asset lifecycle REGISTERED -> COMMISSIONED -> ACTIVE <-> MAINTENANCE -> RETIRED, WORK_ORDER lifecycle, trusted evidence gates | `domain/ModuleCatalog.java` (M23), `OperationsStore`, `external_evidence` | `SevenModuleWorkflowTest`, `OperationsBusinessPgIntegrationTest.m23BiomedicalWork...`, `OperationsAuthorityPgIntegrationTest` |
| PM policy / plan / planner / calendar / occurrences, calibrations, history, availability, lifecycle report (V013) | `MaintenanceService`, `MaintenanceApi`, `domain/MaintenanceRules`, OpenAPI `medicuria-m23-maintenance-v1.yaml` | `MaintenancePgIntegrationTest`, `MaintenanceRulesTest`, `tests/test_m23_openapi_contract.py` |
| Parts usage and costs, service references (V018) | `MaintenanceService.addPartUsage/addCostReference/addServiceReference` | `sparePartsAreRecorded...`, `repairCostsAreAdministrative...`, `externalServiceReferencesAreUnattested...` |
| Safety holds / recall, released by a different person (V030, #188) | `placeHold`, `releaseHold`, `MaintenanceGuards.requireNoActiveHold` | `aSafetyHoldBlocksReturnToService...` |
| Disposal maker-checker and FACILITY_REQUEST (#234) | `ModuleCatalog` M23 steps, `MaintenanceRules.validateFacilityAndDisposal` | `M23FacilitiesDisposalTest`, `retirementNeedsDisposalEvidence...`, `facilityRequest*` |
| Dedicated S02/S04/S05 screens, duplicate-control fix (#274, #296) | `apps/web/components/maintenance/AssetDetailScreens.tsx`, `MaintenancePanel.tsx` | `tests/m23_detail_screens.test.mjs`, `tests/m23_no_duplicate_transitions.test.mjs`, `tests/m23_maintenance_frontend.test.mjs` |
| M23 proxy slot (holds, history, parts, availability reads; planner/plan/policy writes unproxied) | `app/api/operations/proxy/[...segments]/route.ts` slot M23 | `tests/ops_proxy_extension_slots.test.mjs` |

Open and NOT on main: PR #332 (complete EN/FR for ops panels) is still open, so EN/FR for the shared workbench body depends on it. The M23 detail panels themselves carry inline "EN · FR" labels on main.

## 2. Genuine gaps closed in this PR

1. **S02 supplier, warranty, installation** (spec line "Serial, supplier, warranty, installation, commissioning evidence and safety status"). The asset contract lacked them and the panel printed "not recorded". Added as additive, optional, nullable asset fields stored in the existing `items.fields` jsonb (no migration, so no collision with open PRs and no RLS surface change): `supplierName` (same technical-text pattern as manufacturer, no markup), `installedOn` and `warrantyExpiresOn` (strict ISO calendar dates, years 1980..2100, `warrantyExpiresOn` not before `installedOn`). They pass through the existing server field whitelist, so unknown fields were and remain refused. Validation: `MaintenanceRules.validateAssetMetadata` on create and on every transition. UI: S02 identity section shows them; the commissioning form accepts them as optional inputs; workbench create form and screen flow field lists (S01, S02) include them. Pure data: no warranty interpretation, no automatic expiry action, no clinical content.
2. **S03 severity** (spec "Asset, fault, severity, technician, due time and downtime"). Work orders had fault text (`description`), technician, due time and derived downtime, but no severity. Added optional `severity` from a closed administrative list LOW/MEDIUM/HIGH/CRITICAL on WORK_ORDER; it gates nothing and has no clinical meaning (not derived from any clinical threshold). Shown in the S04 order summary and in the workbench create form and S03 flow.
3. **Real PostgreSQL restricted-role negative and concurrency tests that were missing** (new, in `MaintenancePgIntegrationTest`): wrong role on every M23 maintenance write and read (storekeeper/procurement grants and read-only M23), cross-facility within the SAME cell with every M23 permission (reads empty, transitions/holds/plans refused), 10 concurrent transitions at one expected version (exactly one winner, exactly one audit row), 8-way concurrent hold placement (one active hold) and 8-way concurrent release (released once, one outbox event each).

### Observation (not changed)
In the shared transition path the trusted-evidence check runs before the permission check, so a caller without the permission on an evidence-gated step receives `trusted_evidence_required` rather than `capability_denied`. Still refused and rolled back; the test accepts either code. Reordering belongs to the shared state machine (`OperationWorkflow.advance`) and is outside this module PR; reviewer may want it.

### Decisions on the items the coordinator listed
* **Planner / plan / policy write UIs**: kept unproxied. The spec (S01..S05, lifecycle) names no plan, policy or planner screen or action; the maintenance dossier already listed this as the deliberate boundary, and an allow-list that exposed policy approval or planner runs to the browser would put maker-checker and service-identity operations behind the BFF without a spec requirement. Reads (policies, plans, calendar, health, pending inspections) remain proxied. Revisit only if a reviewer adds a requirement and a persona-to-grant mapping.
* **PM scheduling runner**: not implemented and not implementable here. `POST /planner/generate` and `/planner/escalate` need a trusted scheduler (cron or platform job) calling with a service identity holding `m23:pm_plan_run`; `GET /planner/health` reports UNKNOWN/HEALTHY/DEGRADED/STALE and never reports a missing scheduler as healthy. The authorised scheduler is external (integration/operations owner). For synthetic testing a human or script can call the endpoints with a synthetic service JWT.
* **M37 consumption** of `M23_PM_OVERDUE_ESCALATION` outbox events: producer side only; delivery is M37's.

## 3. Requirement-to-source-to-test table (23 spec ids)

Status key: verified = backend behaviour exercised by an automated test on real PostgreSQL 18.6 (restricted role) and no known open gap; partial = built but evidence or behaviour incomplete (reason given); blocked = needs an external reviewer, test lane or decision. No register requirement status was changed from `unverified` (that needs independent review).

| Spec id | Source paths | Test paths | Status |
|---|---|---|---|
| M23-SPEC-LIFECYCLE | ModuleCatalog M23, MaintenanceGuards (offline, calibration, hold), V013, V030 | SevenModuleWorkflowTest, MaintenancePgIntegrationTest (repair/return/hold/calibration tests), OperationsBusinessPgIntegrationTest | verified (backend). "Unsafe devices unavailable" is enforced for return to service and PM projection; there is no allocation consumer in another module that reads availability yet (see section 8) |
| M23-UX-PERSONAS | `m23:*` workforce grants (create, commission, activate, maintenance, return, retire, pm_*, calibrate, hold_*, audit_read, read) | capability_denied cases (new wrong-role test, policy/plan/hold tests) | partial: grants exist; mapping of biomedical engineer / facilities officer to grants not reviewed |
| M23-UX-WORKFLOW | register -> commission -> activate -> offline -> work order -> verify -> return, hold blocks return | OperationsBusinessPgIntegrationTest, aSafetyHoldBlocks... | verified (backend) |
| M23-S01-FIELDS | `/M23/items`, `/maintenance/calendar`, MaintenancePanel, workbench list; fields title/serial/manufacturer/model/supplier/location/safetyClass | m23_maintenance_frontend, calendar tests | partial: "type" is the record type/model, next maintenance comes from the calendar panel, no browser run |
| M23-S01-ACTION | workbench item selection opens detail | tsc, static tests | partial |
| M23-S02-FIELDS | AssetDetailScreens (identity, installation incl. supplier/warranty/install date, evidence, holds) | m23_detail_screens (6), rules tests, supplierWarrantyInstallation... PG test | partial: fields now exist and are validated; no browser render |
| M23-S02-ACTION | COMMISSION / ACTIVATE transitions with `biomed_inspection` trusted evidence | OperationsBusinessPgIntegrationTest, MaintenancePgIntegrationTest | verified (backend) |
| M23-S03-FIELDS | WORK_ORDER fields asset/description(fault)/severity/technician/dueAt, availability report (downtime) | rules + severity PG test, availabilityIsDerived... | partial: severity is a free administrative list, "downtime" is a report not a list column |
| M23-S03-ACTION | OPEN_WORK / ASSIGN_WORK (live on-shift technician) | technicianMustBeALive..., OperationsBusinessPgIntegrationTest | verified (backend) |
| M23-S04-FIELDS | parts, calibration, costs, service references, findings (description), technician | sparePartsAreRecorded..., calibration tests | partial: findings are one text field; no structured tests-performed record beyond inspection reference |
| M23-S04-ACTION | COMPLETE_WORK, record parts/calibration/cost | completingAnOccurrence..., calibration tests | verified (backend) |
| M23-S05-FIELDS | RETURN_TO_SERVICE (workOrderRef, inspectionRef), RETIRE (disposalRef, disposalMethod), holds | retirementNeedsDisposalEvidence..., expiredOrMissing... | partial: "restrictions" are holds only; no restricted-use return state |
| M23-S05-ACTION | RETURN_TO_SERVICE / RETIRE (second person), VERIFY_WORK independent | theVerifierMustBeIndependent..., retirement test | verified (backend) |
| M23-UX01 | five canonical screens, no duplicate routes, import/proxy slots | tests/operations_screen_catalog, ops_proxy_extension_slots, m23_no_duplicate_transitions | partial |
| M23-UX02 | OpenAPI m23 maintenance, permission matrix | tests/test_m23_openapi_contract.py (1 test) | partial: item routes live in the generic `medicuria-operations-controller-routes-v1.json`, the new asset/severity fields are not enumerated in any OpenAPI schema (server whitelist only), no independent field-dictionary review |
| M23-UX03 | none | none | blocked: no screenshots at registered sizes; no serving cell to render the panels |
| M23-UX04 | none | none | blocked: no 320px/zoom evidence |
| M23-UX05 | labelled controls, live regions, WCAG audit PR automated only | other PR | partial: no screen-reader check |
| M23-UX06 | inline EN/FR labels on detail panels | m23_detail_screens | partial: #332 not merged; MaintenancePanel and server error codes EN only |
| M23-UX07 | stale version, denied, replay, race | new concurrency tests, replay test, stale tests | partial: offline/timeout not tested |
| M23-UX08 | scope from verified actor only; FORCE RLS on every table (CI-asserted); cross-cell, cross-facility, wrong-role | anotherCellCannotSee..., new anotherFacility..., new wrongRole... | partial: proxy expiry and export control not tested here |
| M23-UX09 | n/a clinical content; hold/calibration/return safety gates | PG tests | blocked: qualified biomedical-engineering review of policy defaults and safety classes |
| M23-UX10 | none against a deployed API | none | blocked: no representative-load, outage or recovery run; not run against a deployed API |

Denominators: verified 6 / partial 13 / blocked 4 / total 23 (6+13+4=23).

## 4. Tests run (exact)

* Environment: Windows, JDK 25.0.5+8, Maven 3.9.16, Docker container `m26-pg` PostgreSQL 18.6, own database `w9_m23_338` (all `services/operations-core/db/migration/V0*.sql` applied in order with ON_ERROR_STOP; dropped afterwards), runtime role `medicuria_operations_runtime` (NOSUPERUSER NOBYPASSRLS, non-owner); every `medicuria_operations` table verified ENABLE+FORCE RLS (0 violations of 69).
* `mvn -B -ntp test` in `services/operations-core` with `MEDICURIA_OPS_PG_TEST=1` on a freshly created database (final tree): 208 tests, 0 failures, 0 errors, 0 skipped. `MaintenancePgIntegrationTest` 37/37 (31 existing + 6 new: wrong role, cross-facility same cell, transition race, hold place/release race, supplier/warranty/installation, severity), `MaintenanceRulesTest` 10/10 (+2 new), `M23FacilitiesDisposalTest` 3/3. (A second run on a reused database fails some unrelated OperationsBusinessPgIntegrationTest fixtures with duplicate keys; that is database reuse, not a regression, and the evidence above is from fresh databases.)
* `python -m pytest tests/test_m23_openapi_contract.py`: 1 passed.
* `node --test` of `m23_detail_screens` (6, 1 new), `m23_no_duplicate_transitions`, `m23_maintenance_frontend`, `operations_screen_catalog`, `ops_proxy_extension_slots`: 18+ passed, 0 failed.
* `tsc` strict over `AssetDetailScreens.tsx` (scratch tsconfig): 0 errors.
* `tools/verify_module_acceptance.py` (errors: []), `tools/refresh_acceptance_status.py --check` (40 modules reconcile), `tools/check_acceptance_pr_updates.py origin/main` (accounting passed), `tests/test_mega600_registers.py` (11 passed).
* Not run: browser/Chromium render of any M23 panel (no serving cell available to this worker), load tests, hosted CI beyond what GitHub runs on the PR head.

## 5. Dependencies

operations-core needs OIDC (`MEDICURIA_OPS_OIDC_ISSUER`, `MEDICURIA_OPS_OIDC_AUDIENCE`), DB (`MEDICURIA_OPS_JDBC_URL`, `MEDICURIA_OPS_DB_USERNAME`, `MEDICURIA_OPS_DB_PASSWORD`, `MEDICURIA_OPS_DB_RUNTIME_ROLE`), a roster feed provisioning workforce grants and shifts, an evidence issuer writing `external_evidence` (outside the runtime role), and a trusted scheduler for the planner. M37 consumes the overdue outbox event.

## 6. Blocked vs unblocked workflows

Unblocked (engineering): register asset (incl. supplier/warranty/installation), commission with independent inspection evidence, activate, take offline, work order with severity, assign a live on-shift technician, record parts, costs, service references, calibration, complete and independently verify, return to service (blocked by active hold, missing/expired evidence or lapsed calibration), retire with disposal evidence and second person, safety holds placed and released by different people, FACILITY_REQUEST triage/assign/resolve, PM policy/plan maker-checker, planner run via API, calendar, history, availability and lifecycle reports.
Blocked/open: scheduler, M37 delivery, allocation consumers of availability, restricted-use returns, structured test records, browser/responsive/accessibility/UX evidence, biomedical-engineering review of policy defaults.

## 7. SAFE TO ENABLE IN SYNTHETIC-DATA TESTING ONLY

Prerequisites for all rows: isolated test deployment, synthetic fixtures only, migrations V001..V072 as on main applied in order, runtime role non-owner NOBYPASSRLS, OIDC and DB settings above, workforce grants issued to synthetic users, synthetic evidence rows inserted by the migration owner (never by the runtime role). No feature flag gates M23; enablement is by grants.

| Flow | Config needed |
|---|---|
| Register / edit asset fields incl. supplier, installation, warranty | `m23:create` |
| Commission, activate | `m23:commission`, `m23:activate` (different user from creator) plus synthetic `biomed_inspection` evidence |
| Take offline, work order, assign, complete, verify | `m23:maintenance`; technician is a synthetic workforce member on shift with `m23:maintenance`; verifier differs from technician |
| Parts, cost and service references, calibration | `m23:pm_record`, `m23:calibrate` (+ synthetic `calibration_safe` evidence), `m23:read` |
| Return to service, retire | `m23:return`, `m23:retire` (+ evidence; retire needs disposal ref/method and a second person) |
| Safety holds | `m23:hold_place`, `m23:hold_release` (different users) |
| PM policy and plan maker-checker, calendar, history, availability, lifecycle | `m23:pm_propose`, `m23:pm_approve`, `m23:read`, `m23:audit_read` |
| Planner run and escalation | service-identity JWT with `m23:pm_plan_run` called by hand or script (no scheduler exists) |
| FACILITY_REQUEST | `m23:*` request steps per ModuleCatalog |
| Screens | `/workforce/clinical/M23-S01..S05` through the ops BFF, once a serving cell exists |

## 8. DISABLED / NOT ENABLEABLE

| Flow | Reason |
|---|---|
| Automatic PM scheduling | Missing external input: no authorised scheduler; endpoints exist, nothing triggers them |
| Planner / plan / policy writes from the browser | Intentionally unproxied (section 2); API-only |
| Overdue notifications to staff | M37 consumption/recipients not configured; outbox contract only |
| Enforcement of "unsafe equipment blocked from allocation" in other modules | No consumer reads M23 availability/holds yet (missing integration, not a clinical gate) |
| Manufacturer / supplier attestations, GL posting of costs | Missing external input; references are stored unattested by design |
| Browser verification of any M23 panel | Blocked: no serving cell was available to this worker; panels were checked by tsc, static tests and server-render only |
| Evidence issuance in production | Missing configuration: issuer outside the runtime role is not wired |

## 9. What the independent reviewer must verify

1. Re-run the PostgreSQL suite on a clean database as the restricted role; confirm FORCE RLS on every table and the cross-cell, cross-facility, wrong-role and concurrency cases.
2. Biomedical-engineering sign-off of the safe-default intervals, safety classes and the closed severity list; confirm severity is purely administrative.
3. Whether supplier, warranty and installation should also be structured (supplier reference to M21, warranty terms) rather than free administrative fields.
4. Persona-to-grant mapping for biomedical engineer and facilities officer.
5. The evidence-before-permission ordering observation in section 2.
6. Browser, responsive, accessibility and EN/FR evidence for M23 screens (not produced here) and the status of #332.
7. That no acceptance status was moved without evidence (all requirement statuses remain `unverified`).
