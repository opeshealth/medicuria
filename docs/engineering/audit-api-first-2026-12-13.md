# API-first audit of Medicuria at `origin/main` (13 December 2026)

Read-only audit of `origin/main` at commit `0beb9f31d` (13 Dec 2026, 02:49 UTC). Everything was read through `git` (`git show`, `git grep`, `git ls-tree`) or from a `git archive` of `origin/main` unpacked into this session's scratchpad. The working tree in `D:\Medicuria` was not used. Nothing was built and nothing was run against a service.

It re-measures section 1.2 of `docs/engineering/backend-target-architecture-plan-2026-12-12.md` (12 Dec). Note: `docs/spec/02-api.md` (on main, dated 13 Dec) already states the API conventions in prose and repeats the 12 Dec deviation list. Section 4 below turns that prose into rules a CI check can enforce, without contradicting it.

## 0. Headline numbers: 12 Dec compared with today

| Measure | 12 Dec plan | Today (`origin/main`) |
|---|---|---|
| OpenAPI documents | 63 | **65**: 64 in `contracts/openapi/`, plus `apps/deployment-manager/api/openapi.json`. 3 of them have no operations (`registration-draft`, `registration-release-gate`, `operations-record-dtos`, which holds schemas only) |
| OpenAPI version | 3.1 | All 65 are `3.1.0`. Enforced by `tests/test_openapi_versions.py`, which runs on every PR |
| Operations | 1,298 | **1,313** |
| Spring MVC routes with a contract | ~85% of all routes | **970 of 1,159 Spring routes (83.7%)**. clinical-core: about 297 of about 333 (estimated). Including the web-hosted identity routes, about **83% overall** |
| Operations without a success-response schema | 44% | **563 of 1,313 (42.9%)** |
| Operations with an example | not measured | **18 of 1,313 (1.4%)**: 16 in triage-to-consultation, 2 in workflow rules |
| Operations without an `operationId` | not measured | 23 |
| Contracts generated from Java | 8 | 8 (unchanged). 2 more are written by Python scripts |
| Error shapes in contracts | 4 | **7**, plus 633 operations (48%) that document no error body at all |
| Error shapes at runtime | 2 | **3**. None is `application/problem+json` |
| `application/problem+json` | none | Declared on 21 operations (m06 14, OHN 5, foundation 2). Only the draft `medicuria-foundation.yaml` has an RFC 9457 shape. No runtime code emits it |
| Correlation IDs | none | clinical-core sends an `X-Request-ID` on every response, but makes a new one for each request and ignores any incoming ID. Declared in 2 contracts. Spring services, staff-signin and the web BFF send none |
| Security scheme names | 11 | 11 (unchanged) |
| Linter or breaking-change check | none | none (unchanged) |
| Deprecated operations, `Deprecation`/`Sunset` headers | none | none |

## 1. Per service

Method:
- **Spring routes** come from `@RequestMapping`, `@GetMapping`, `@PostMapping` and `@PutMapping` in `services/*/src/main`: class-level base path plus method path, path parameters normalised. Every mapping in the repo is a string literal (no constants), so this list is exact.
- **Contract operations** are matched by method and normalised path, with the contract's `servers` path prefix applied.
- **clinical-core** has no annotations. Its routes are regular expressions inside 36 `*HttpHandler` classes, dispatched from `services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java` lines 365–402. Its counts are estimates read from those patterns.
- **"No schema"** means the operation has no 2xx response with `content.*.schema`. A 204 or a 202 with no body, and 3xx responses, are not counted as missing.

| Service | Contract file(s) | Ops | Routes | No contract | Ops with no success schema | Generated from code |
|---|---|---|---|---|---|---|
| analytics-core | m28-analytics | 71 | 71 | 0 | 0 | yes, `tools/gen_m28_openapi.py` |
| audit-core | m34-audit | 16 | 16 | 0 | 13 | no |
| cell-lifecycle-core | m39-fleet | 40 | 40 | 0 | 0 | yes, `gen_m39_openapi.py` |
| clinical-content-core | m30-content | 56 | 56 | 0 | 0 | no |
| hr-payroll-core | m24-hr | 93 | 93 | 0 | 0 | yes, `gen_m24_openapi.py` |
| insurance-core | m20-insurance | 31 | 31 | 0 | **31** | no |
| integration-management-core | m35-integrations | 21 | 21 | 0 | 13 | no |
| nutrition-core | m26-nutrition | 40 | 40 | 0 | 0 | no |
| offline-sync-core | m38-offline | 36 | 36 | 0 | 0 | yes, `gen_m38_openapi.py` |
| **operations-core** | 15 files (see note 1) | 304 | 381 | **96** | **198** | route lists derived from Java (see note 1) |
| pharmacy-core | m13-pharmacy, statistics | 38 | 40 | 0 | 37 | yes, `gen_m13_openapi.py` |
| **portal-core** | **none** | 0 | 52 | **52** | – | – |
| privacy-core | m32-privacy | 32 | 32 | 0 | 25 | no |
| programmes-core | programmes, statistics | 106 | 110 | 2 | 0 | yes, `gen_programmes_openapi.py` |
| referrals-core | m16-referrals, statistics | 12 | 23 | 9 | 11 | no |
| reliability-core | m40-reliability | 50 | 50 | 0 | 0 | yes, `gen_m40_openapi.py` |
| scheduling-core | m02-scheduling, statistics | 33 | 38 | 3 | 30 | no |
| **specialty-core** | statistics only | 0 | 21 | **19** | – | – |
| staff-signin | none | 0 | 8 | 8 (mostly HTML form pages; only `POST /internal/redeem` and `GET /healthz` are machine calls) | – | – |
| **Spring total** | | | **1,159** | **189** | | |
| clinical-core (handlers, not annotations) | 24 files (see note 2) | ~297 | ~333 (estimate) | **~36** (estimate) | 200 | m11 laboratory from Java (`gen_m11_openapi.py`). m03-triage-restricted and m040506 are written by Python scripts (`tools/add_v570_openapi.py`, `tools/write_longitudinal_contract.py`) |
| M33 identity (Next.js, `apps/web/lib/identity-and-access/*-http.mjs`) | none | 0 | 26 | **26** | – | – |
| deployment-manager (Node) | `apps/deployment-manager/api/openapi.json` | 13 | not counted | not checked | 0 | no |
| Other contracts with no service of their own | OHN exchange (5 ops, a contract for calling OHN, which is outside), foundation (2, draft), loopback-read-boundary (4, a test boundary), appointments-quarantine (1) | 12 | – | – | 5 | – |

Note 1. operations-core contracts:
- The 15 files: m14-recovery-handover, native-signing, m19-billing, m21 ×4, controller-routes, shared, m22-stores, m23, m25-transport, m27, m29-facility-profile, m31-documents, m37-notification, facility-settings, evidence-issuance (+ record-dtos, schemas only).
- They carry `x-java-controller` and `x-parity-level: "routes, methods, permissions and request body field names; response bodies are JSON documented by the Java service"`. They are route lists copied from the controllers, not designs.

Note 2. clinical-core contracts:
- The 24 files: m01 ×3, m03 ×4, m04 ×2, m040506, m05 ×4, m06, m07, m08, m09, m10, m11, m12, triage-to-consultation, clinical-workflow-rules, and the clinical part of statistics.

### 1a. Routes with no contract (full list)

**operations-core (96):**
- **M14 surgery, 18** (`M14Api.java`):
  - `GET/POST /api/v1/operations/M14/cases`
  - `GET /cases/{id}`
  - `POST /cases/{id}/` + `anaesthesia | cancel | checklist | exception-approvals | exceptions | intraop | outcome | readiness | recovery | schedule | start`
  - `GET/POST /M14/config`, `POST /config/decision`, `GET /config/status`
- **M15 blood bank, 17** (`BloodApi.java`):
  - `GET custody-receivers`, `GET open-reactions`, `GET policies`, `GET policy-status`
  - `GET/POST lab-results`, `POST lab-results/{id}/decision`
  - `GET/POST policy-proposals`, `POST policy-proposals/{id}/decision`
  - `GET/POST units`, `GET units/{id}`, `POST units/{id}/actions`
  - `GET units/{id}/screening | trace | transfusion`
- **M19 billing relay, 7** (`RelayApi.java`):
  - `GET/POST billing/relay/consumers`, `POST consumers/{id}/approve | retire`
  - `GET dead-letters`, `GET deliveries`, `POST deliveries/{id}/requeue`
- **M27 authority evidence, 7** (`MortuaryEvidenceApi.java`):
  - `GET/POST authority-evidence/requests`, `POST requests/{requestId}/decision | revocation`
  - `GET settings`, `POST settings/{key}`, `POST settings/{key}/{version}/decision`
- **M29, 12:**
  - `CasualtyBoardApi`: `GET/POST casualties`, `POST casualties/{casualtyId}/commands`
  - `EmergencyStatusApi`: `GET/POST emergency-status`, `GET emergency-status/history`
  - `HospitalAreasApi`: `GET/POST hospital-areas`, `GET hospital-areas/settings`
  - `M29InForceApi`: `GET hierarchy`, `GET items/{itemId}/impact`, `GET publications/in-force`
- **M31, 5:**
  - `M31TemplateApi`: `POST items/{itemId}/signature-requests`, `GET/POST templates/{itemId}/definition`
  - `DocumentRetentionApi`: `GET retention/catalogue`, `GET retention/review-due`
- **M36 devices, 30** (`M36Api.java`):
  - associations (3), devices and mappings (6), `entities/{id}/audit`, `gateway-keys/{id}/decision`
  - gateways with diagnostics, claim, keys and reports (9), `mappings/{id}/decision`
  - models (3), policy (3), readings (3)

**portal-core (52, all):**
- `PortalApi.java`: staff side
  - `access/evaluate`
  - accounts, with activate, close, reinstate, suspend and verify
  - config
  - corrections, with resolve
  - proxy-grants, with activate, revoke and verify
  - releases, with approve and withdraw
- `PatientApi.java`: patient side
  - `me/appointments`, with services, slots, by id, cancel and check-in
  - `me/bills`, with currency-names and pay
  - `me/corrections`, `me/home`, `me/preferences`, `me/queue-status`
  - `me/record`, with open
  - `me/threads`, with teams, by id, messages and read
  - staff `threads`, with reply
  - staff `appointments/{id}/decide`
- `PortalTimeZoneApi.java`: `me/time-zone`

**specialty-core (19 of 21):**
- `SpecialtyApi.java`:
  - `GET config`
  - `POST config/closure-reasons`, `POST config/packages`, `POST config/packages/{id}/{operation}`
  - `POST config/pathways`, `POST config/pathways/{id}/{operation}`
  - `GET/POST episodes`, `GET episodes/{id}`
  - `POST episodes/{id}/assessments | cancel | close | followups | order-links | start-treatment`
  - `GET episodes/{id}/history`
  - `POST followups/{followupId}/resolve`
- `SpecialtyStatisticsApi.java`: `GET/PUT statistics/settings/antenatal-contact-purpose-codes`

**referrals-core (9):**
- `ReferralEvidenceApi.java` (7):
  - `GET/POST evidence/requests`, `POST requests/{requestId}/decision | revocation`
  - `GET evidence/settings`, `POST settings/{key}`, `POST settings/{key}/{version}/decision`
- `ReferralStatisticsApi.java`: `GET/PUT statistics/settings/referral-reason-groups`

**scheduling-core (3):** `POST /api/v1/scheduling/patient-proofs/revocations`, `GET/POST /api/v1/scheduling/staff-resources` (`SchedulingApi.java`).

**programmes-core (2):** `GET/POST /api/v1/programmes/identity/merge-notices` (`Api.java`).

**staff-signin (8):** `GET /start`, `POST /signin`, `POST /signin/first`, `POST /signin/pin`, `GET/POST /change-pin`, `POST /internal/redeem`, `GET /healthz` (`SignInController.java`).

**clinical-core (~36, estimated from the handler patterns; methods inferred from the dispatch code):**
- `triage/ConsultationHttpHandler.java`, 8:
  - `GET consultation-points/resolve`, `GET consultation-points/staff-candidates`
  - `POST consultation-points`, `POST consultation-points/{p}`
  - `POST consultation-points/{p}/staff | staff-removal | qr-token`
  - `GET consultation-queue/encounter/{e}/triage`
  - The contract has only `GET consultation-points`.
- `triage/ConsultationArrivalHttpHandler.java`, about 9:
  - `GET/POST consultation-arrivals`, `POST self`, `GET self/point`, `GET self/status`
  - `GET/POST questions[/{id}]`, `POST {id}/identify`, `POST {id}/cancel`
- `triage/QueueCallHttpHandler.java`, 5: `GET queue-calls/display/{p}`, `GET patients/{p}`, `GET subjects/{s}/history`, `GET points`, `POST points/{p}/door`
- `facility/NurseShiftAssignmentHttpHandler.java`, 4: `GET nurse-assignments/mine`, `GET/POST wards/{w}/nurse-assignments`, `POST nurse-assignments/{id}/end`
- `production/StaffCellHttpHandler.java`, 5:
  - `GET security/session`, `POST security/patient-disclosure`, `POST security/encounter-disclosure`
  - `GET /api/v1/patients/{id}` and `GET facility/context` appear only in the test contract `medicuria-loopback-read-boundary.yaml`.
- `longitudinal/EncounterWorklistHttpHandler.java`: `GET /api/v1/clinical/encounters/worklist`
- `longitudinal/LongitudinalHttpHandler.java`: `GET .../encounters/{e}/notes` (list). Only `notes/{noteId}` is in the contract.
- `imaging/ImagingViewerGate.java`: `GET /api/v1/imaging/viewer-gate/**` (a proxy)
- `/health/live` and `/health/ready`: only in the loopback test contract

**M33 identity in Next.js (26):**
- `grant-admin-http.mjs`:
  - `GET requests | grants | profiles | audit`
  - `POST requests`, `requests/{id}/decision`, `profiles`, `profiles/standard`, `grants/revoke`
- `screens-http.mjs`:
  - `GET accounts | roles | privileges | procedures | sessions | audit | break-glass | break-glass-eligible | break-glass-audit`
  - `POST accounts`, `accounts/{id}/verify`, `privileges`, `privileges/{id}/decision`, `sessions/{id}/revoke`, `break-glass`, `break-glass/{id}/review`, `break-glass/{id}/revoke`
- These routes read and write PostgreSQL directly from the web app (`apps/web/lib/identity-*.mjs`), which section 2 of AGENTS.md forbids for new code.

Reverse drift (contract operations with no Spring route): none. The only orphans are the 3 clinical statistics operations, which clinical-core serves.

Note on m02-scheduling: it has generic paths such as `/api/v1/scheduling/{collection}/page`. They match many concrete routes, so scheduling's coverage is somewhat overstated.

### 1b. Operations without a success-response schema, by file (largest first)

| File | Ops |
|---|---|
| m19-billing | 102 (all) |
| m11-laboratory | 48 (all) |
| m13-pharmacy | 37 of 38 |
| m10-nursing | 35 (all) |
| m20-insurance | 31 (all) |
| m02-scheduling | 30 of 33 |
| m32-privacy | 25 |
| m12-imaging | 22 (all) |
| operations-controller-routes | 21 (all) |
| native-signing | 17 (all) |
| m22-stores | 16 (all) |
| m34-audit | 13 |
| m35-integrations | 13 |
| m04-adt | 13 (all) |
| m25-transport | 12 (all) |
| m07-allergies | 12 |
| m16-referrals | 11 |
| m09 | 11 |
| m21 ×4 | 28 (all) |
| m04-beds | 10 |
| m01-attributes | 9 |
| m01-registry | 8 |
| m05 practitioners, attachments | 7 each |
| m06, m05-diagnoses, m040506, loopback | 4 each |
| m03-acuity, m01-identity-extensions | 3 each |
| facility-settings | 2 |
| OHN | 1 |

Fully described: m08, m14, m23, m24, m26, m27, m28, m29, m30, m31, m37, m38, m39, m40, programmes, statistics, triage-to-consultation, workflow-rules, m03 emergency, annotations and restricted.

Paged list responses are almost never described. Of 144 GET operations that take paging parameters, only 21 document a response envelope (14 `{items,page,size,total}`, 7 with `nextCursor`).

## 2. Checks that exist today

**Always on, every PR, no path filter:**
- `.github/workflows/unwired-tests.yml` "Python contract tests" step. Its contract and parity checks:
  - `tests/test_openapi_versions.py`: every file parses, has no duplicate keys, is 3.1.x and does not use `nullable`. This is the only check that covers every contract.
  - `tests/test_api_reference_current.py`: `docs/api/triage-to-consultation.md` matches the contract and its examples validate.
  - Source-comparison parity tests: `test_triage_to_consultation_contract.py`, `test_m29_facility_profile_openapi_parity.py`, `test_m01_attributes_contract.py`, `test_m12_imaging_contract.py`, `test_m05_practitioner_registry_contract.py`, `test_loopback_http_contract.py`, `test_triage_v570_read_contract.py`, and the older `test_v130`, `test_v140`, `test_v300` and `test_v560` checks.
- `.github/workflows/engineering-checks.yml`: `tests/test_contract.py`, which covers only `medicuria-foundation.yaml`.

**Path-filtered: they run only when the PR touches the listed paths.** Each compares the contract with Java source as static text; none starts the service.

| Service or module | Check | Workflow |
|---|---|---|
| analytics (m28) | `tests/test_m28_openapi_contract.py` (regenerates and compares) | `m28-analytics-ci.yml` |
| audit (m34) | `test_m34_audit_openapi.py` | `m34-audit-web.yml` |
| fleet (m39), offline (m38), reliability (m40), HR (m24) | `test_m39/m38/m40/m24_openapi_contract.py` (generator, then a staleness check) | `m39-fleet-ci.yml`, `m38-offline-ci.yml`, `m40-reliability-ci.yml`, `m24-hr-ci.yml` |
| content (m30), nutrition (m26), maintenance (m23) | `test_m30/m26/m23_openapi_contract.py` | `m30-content-ci.yml`, `m26-nutrition-ci.yml`, `m23-preventive-maintenance-ci.yml` |
| insurance (m20), billing (m19), transport (m25), documents (m31), native signing, operations controllers, evidence issuance | `test_m19_m20_openapi_parity.py`, `test_m25_…`, `test_m31_…`, `test_native_signing_…`, `test_operations_controller_openapi_parity.py`, `test_operations_evidence_issuance_contract.py` | `operations-controller-openapi-parity.yml` |
| operations shared | `test_operations_openapi_parity.py`, `test_operations_record_dto_parity.py` | `operations-openapi-parity-ci.yml`, `operations-record-dto-parity.yml` |
| procurement (m21), stores (m22) | 5 × `test_m21_*`/`test_m22_*_openapi_parity.py` | `m21-m22-contract-parity.yml` |
| mortuary (m27), notifications (m37) | `test_m27_mortuary_contract.py`, `test_m37_notification_openapi_parity.py` | `m27-contract-parity.yml`, `m37-notifications-web.yml` |
| integrations (m35) | `test_m35_integrations_openapi.py` | `m35-integrations-web.yml` |
| pharmacy (m13), laboratory (m11) | `gen_m13`/`gen_m11` + `git diff --exit-code` + `test_m13`/`test_m11_*_contract.py` | `m13-pharmacy-gated-ci.yml`, `m11-laboratory-gated-ci.yml` |
| programmes | `gen_programmes_openapi.py --check` | `programmes-exchange-ci.yml` |
| scheduling (m02) | `tests/m02_scheduling_openapi.test.mjs` | `m02-scheduling-web.yml` |
| referrals (m16) | `tests/m16_referrals_openapi.test.mjs` | `m16-referrals-web.yml` |
| clinical-core m01, m03, m04, m05, m06, m07, m08, m10 | `test_m01_registry_contract.py`, `test_m03_*_contract.py`, `test_m04_*`, `test_m040506_route_parity.py`, `test_longitudinal_contract.py`, `test_m05_*`, `test_m06_*`, `test_m07_*`, `test_m08_*`, `test_m10_*` | the m01–m10 CI workflows |
| triage → consultation, **against a running service** | `tools/validate_recorded_http.py`, fed by `tests/m03_triage_to_consultation.browser.cjs` | `m03-triage-to-consultation.yml`, path-filtered plus manual. Records at the web BFF, not at the service |
| deployment-manager | `apps/deployment-manager/tests/openapi.test.mjs` | `sedm-ci.yml` |

**No contract check at all:**
- portal-core and specialty-core: no contract exists.
- privacy-core: a contract exists, but no test compares it with the code.
- staff-signin and M33 identity.
- clinical-core's m09 dose administration: `m09-administration-ci.yml` lists no contract test.

**Lint and breaking change:** no Spectral, Redocly, vacuum, oasdiff, openapi-diff, schemathesis, Prism, Dredd or openapi-generator anywhere in `.github`, `tools`, `tests` or `package.json`. No breaking-change check exists. The only rules applied to every contract are "3.1.x and no `nullable`".

## 3. Convention gaps

**Error shapes in contracts (7):**

| Shape | Ops | Where |
|---|---|---|
| `{error, details}` | 500 | the generated Spring "Platform" services: m24, m26, m28, m30, m38–m40, programmes, statistics |
| `{error}` | 88 | m23, m27, m31, native-signing, m35 `IntegrationError`, deployment-manager |
| `{status, code}` | 59 | clinical-core: m08, triage-to-consultation, workflow-rules, and m06 (labelled problem+json) |
| `{code, error, message}` | 23 | m37 |
| `{code, error}` as problem+json | 5 | OHN exchange |
| `{code, gate, status}` | 3 | m01 fail-closed |
| RFC-style `{type, title, status, correlationId}` | 2 | foundation, draft |

633 operations document no error body at all.

**Error shapes at runtime (3):**
- **Spring services:** `{"error": code}`, with `"details": [...]` in the Platform services.
  - Written by one `@RestControllerAdvice` per service, 21 copies. Examples: `analytics/Platform.java:108`, `operations/OperationsErrors.java:41`, `billing/BillingErrors.java`, `blood/BloodErrors.java`, `devices/M36Errors.java`, `portal/PortalPlatform.java:82`.
- **clinical-core:** `{"status": n, "code": "..."}` sent as `application/json`, from `http/ClinicalResponse.problem`.
- **M33 web:** `{error: code}`.
- No Java code uses `ProblemDetail` or `problem+json`.

**Correlation:**
- clinical-core: `ClinicalResponse.send` sets `X-Request-ID`. The ID is a fresh `UUID.randomUUID()` (29 handlers), so an incoming ID is not carried through.
- Spring services and the web BFF: no request ID. The only other `X-Request-Id` is outbound, in `FhirR4HttpOutboundAdapter.java:86`.

**Idempotency:**
- Of 783 write operations in the contracts: 483 declare the `Idempotency-Key` header and 192 declare `commandId` in the body. None declares both, and **108 declare neither** (mostly m21 procurement, m25, m37, controller routes and m03 annotations).
- At runtime both styles exist: clinical-core uses `commandId` (70 files), operations-core uses both.
- `ETag`/`If-Match`: one contract operation. Runtime: clinical-core and cell-lifecycle only.

**Pagination (4 styles):**
- `limit` alone: 84 parameter uses
- `page` + `size`: 62. This is the Platform services, m09 and m05 note-signature.
- `limit` + `offset`: 17. This is m19, m28, m31, m32 and m34.
- keyset `after` or `cursor`: 12. This is m01, m02, m10, m16, operations-shared, triage-to-consultation, OHN and statistics.
- Response envelopes are mostly undocumented (see 1b).

**Security scheme names (11):**

| Name | Files |
|---|---|
| `bearerAuth` | 28 |
| `hospitalWorkforceBearer` | 15 |
| `oidc` | 9 |
| `facilityStaffJwt` | 3 |
| `bearer` | 2 |
| `providerHmac` | 2 |
| `AdministrativeSession` | 1 |
| `oauth2` | 1 |
| `testBearer` | 1 |
| `staffBearer` | 1 |
| `client` | 1 |

**Versioning in paths:**
- 1,292 of 1,313 operations sit under `/api/v1`. The exceptions:
  - deployment-manager `/api/...` (no version)
  - `/internal/v1/appointments/preflight`
  - `/health/*`
  - OHN, an outside base URL
- staff-signin serves from the root path.
- How the base path is declared is inconsistent: as a `servers` path (`/api/v1/hr`, `https://{cellHost}/api/v1`), or inside every path (most others), or as placeholder hosts (`*.example.invalid`, `operations.invalid`).
- No contract uses `deprecated: true`. No `Deprecation` or `Sunset` header is declared or sent. Contract `info.version` values range from `0.1.0` to `1.1.0`, plus labels like `0.30.0-quarantine` and `0.8.0-preintegration`, and no policy says what they mean.

**Product layer:**
- `docs/api/README.md` and `docs/api/SANDBOX.md` exist, but for the triage-to-consultation workflow only.
- The sandbox gives no token to outside clients. `SANDBOX.md` says so.
- The only SDK is `packages/offline-device-sdk`, the M38 device client. It is hand-written, not generated.
- There is no catalogue of all contracts, no partner credentials or quotas, and no FHIR server. The only FHIR is a per-dose `GET .../medication-administrations/{doseId}/fhir` and an outbound adapter in M35.

## 4. The "API as a product" standard, as rules a CI check can enforce

Proposed home:
- the rules: `docs/spec/02-api.md` §2, already the agreed prose, plus an ADR in `docs/architecture/decisions/`;
- the checker: `tools/check_api_standard.py`, using PyYAML and jsonschema, which CI already installs;
- the exceptions: `registers/api-standard-baseline.json`, holding today's exceptions per rule and file.

CI fails on any **new** exception, and the baseline may only shrink: the same ratchet used for `registers/hardcoded-settings-allowlist.json`. A third-party linter such as Spectral or oasdiff is optional and needs decision D3. Every rule below can be checked in Python without one.

| # | Rule | Check |
|---|---|---|
| A1 | Every implemented route has exactly one contract operation, and every operation has a route. | Route inventory: Spring annotations (as in this audit), plus a `routes()` export from each clinical-core handler (add a static `ROUTES` list beside the regexes), plus M33 and staff-signin `/internal/*`. Runs on every PR, with no path filter. |
| A2 | `openapi: 3.1.x`. `info.version` is semver with no labels. `info.x-owner-service` names a directory under `services/`. `servers: [{url: /api/v1/<area>}]`, relative, with no placeholder hosts. | parse |
| A3 | Every path is under `/api/v{n}/`. Allowed exceptions: `/health/live`, `/health/ready`, `/internal/v{n}/…`, and staff-signin's HTML pages. | regex |
| A4 | Every operation has an `operationId` that is unique across all contracts and camelCase, and has a `summary` and a `tags` entry. | parse |
| A5 | Every 2xx except 204 has `content.application/json.schema`, or a declared binary media type. Every schema reached from it has `type`, and objects state `required` and `additionalProperties`. | parse and walk |
| A6 | Errors follow RFC 9457. Every 4xx/5xx response is a `$ref` to `common.yaml#/components/responses/*` with media type `application/problem+json` and schema `Problem`: `type` (URI), `title`, `status`, `code` (stable snake_case), `correlationId`, optional `detail`, `instance`, `errors[]`. The legacy `error` member is allowed during rollout. Each operation documents 401, 403, 422 (if it has a body), 404 (if it has a path parameter), 409 (writes), 429 and 503. | parse |
| A7 | Correlation. Every operation declares the `X-Request-ID` request parameter (optional, UUID) and the response header (required). The server echoes a valid incoming ID, otherwise makes one, and puts it in `Problem.correlationId`. | parse; runtime via recorded exchanges |
| A8 | Idempotency. Every POST, PUT, PATCH and DELETE that changes state references `common.yaml#/components/parameters/IdempotencyKey` (header `Idempotency-Key`, UUID, required for creates and commands). A body `commandId` may stay, marked `x-idempotency-alias: commandId`. A reused key with a different body gets 409 or 422 `idempotency_key_reused`. | parse |
| A9 | Lists. A GET returning a collection takes `limit` (1–200, with a default) and `cursor` (opaque), and returns `{items: [...], nextCursor: string or null}`. `page`, `size` and `offset` are forbidden in new operations. Existing ones stay in the baseline and gain `cursor`/`nextCursor` as additions. | parse |
| A10 | Security. Only these scheme names: `staffBearer` (OIDC JWT, staff), `patientBearer` (portal), `partnerClient` (OAuth2 client credentials through M35), `providerHmac` (inbound webhooks). Every operation has `security`, or `security: []` together with `x-public-reason`. Each operation declares `x-required-permission`; operations-core already does this. | parse |
| A11 | Examples. Every request body and every documented 2xx and 4xx response has at least one `example`, and every example validates against its schema with JSON Schema 2020-12. This extends what `test_api_reference_current.py` already does. | jsonschema |
| A12 | Deprecation. An operation with `deprecated: true` must have `x-sunset` (a date at least 180 days after the merge) and must declare the `Deprecation` (RFC 9745) and `Sunset` (RFC 8594) response headers. Removal is allowed only after the sunset date. | parse and date |
| A13 | Breaking change. Compared with the PR merge base (`git show <base>:file`), the change fails when it: removes an operation or a response property; adds a required request field or parameter; narrows an enum or a type; or changes a status code or media type. The exception is a new `/api/v{n+1}` path with a raised major `info.version`. | diff of two parsed documents |
| A14 | Records that carry a version return `ETag`. Their updates take `If-Match` and document 412. | parse (`x-versioned: true`) |
| A15 | The contract is the source. No tool writes into `contracts/openapi/` in CI. Generators run only with `--check`. | grep the workflows and tools |
| A16 | Long-running work returns 202 with `Location` pointing to a status resource. | parse (`x-async: true`) |
| A17 | Recorded exchanges. Each workflow journey feeds `tools/validate_recorded_http.py`. Recording moves from the BFF to the service boundary, so headers (A7, A12) are checked. | workflow |

## 5. Ordered plan: smallest steps first

Sizes: S is a day or two, M about a week, L several weeks. Every step adds and never breaks: legacy fields, `commandId` and `page/size` stay until a v2.

1. **(S) Lock the rules.**
   - Write an ADR "API conventions" recording decision D4 (problem+json) and the A1–A17 list.
   - Add a shared `contracts/openapi/common.yaml` with `Problem`, `IdempotencyKey`, `RequestId`, `Cursor`/`Limit`, `PageOfItems`, and the 4 security schemes.
   - No code changes.
2. **(S) Add `tools/check_api_standard.py` with the baseline register** (A2–A6, A8–A12, A15), and run it in `unwired-tests.yml`, which has no path filter. The baseline starts at today's numbers and only shrinks.
3. **(S) Breaking-change diff (A13)** against the merge base, in the same workflow.
4. **(S) One route-inventory check for every service (A1), always on.**
   - Spring: an annotation scan, about 60 lines.
   - clinical-core: add static route lists to its 36 handlers. They are read by the check only, so behaviour does not change.
   - This closes the "no test" gap for privacy-core and m09 without new per-module tests.
5. **(S) Rename the security schemes (A10).** This edits contracts only, and clients do not see scheme names.
6. **(S) Small contract gaps.** These are scheduling 3, programmes 2, referrals 9, specialty statistics 2, and staff-signin `/internal/redeem` and `/healthz`.
7. **(S each, 8 in all) Generated contracts stop being written.** For m11, m13, m24, m28, m38, m39, m40 and programmes, switch the generators to `--check` only and commit the contract as the source. Do the same for `add_v570_openapi.py` and `write_longitudinal_contract.py`.
8. **(M) Correlation ID (A7).**
   - One servlet filter, copied into the 20 Spring services, or better a shared library (the plan already calls for one).
   - clinical-core `ClinicalResponse`: use the incoming valid `X-Request-ID`.
   - The BFF forwards `X-Request-ID`.
9. **(M) Problem+json at runtime (A6).**
   - Change the 21 `@RestControllerAdvice` copies and `ClinicalResponse.problem` to emit `type`, `title`, `status`, `code` and `correlationId`, keeping `error` and `details`.
   - The content type changes to `application/problem+json`. First check every BFF proxy that tests for `application/json`, under `apps/web/lib/*proxy*` and `apps/web/app/api/**`. This audit did not check them.
10. **(M) Medium contract gaps.**
    - specialty 19, M31 5, M27 authority evidence 7, M19 relay 7, M29 12
    - clinical-core about 36: queue calls, arrivals, consultation-point administration, nurse assignments, staff cell, encounter worklist, notes list, viewer gate
11. **(M) Large contract gaps.** M14 18 and M15 17, then M36 30, then portal 52 (patient-facing, so the highest product value), then M33 26 (write it now for the BFF routes; it moves with the identity-core work).
12. **(L, ongoing) Response schemas and examples (A5, A11).**
    - Order by size: billing 102, laboratory 48, pharmacy 37, nursing 35, insurance 31, scheduling 30, privacy 25, imaging 22, controller routes 21, the rest about 200.
    - Seed the schemas from recorded demo exchanges (synthetic data only), then review by hand.
13. **(M, ongoing) Idempotency and lists (A8, A9, A14).**
    - Declare `Idempotency-Key` on the 108 writes that have neither key. clinical-core accepts the header as an alias of `commandId`.
    - Add `cursor`/`nextCursor` alongside `page/size` and `offset`.
14. **(M) Recorded-exchange journeys for every built workflow (A17).** Move recording to the service boundary.
15. **(M) Product layer.**
    - Extend `tools/render_api_reference.py` to render every contract into `docs/api/` as the catalogue.
    - Write the version and deprecation policy page (A12).
    - Generate TypeScript clients for the web and phone apps (decision D3 on the tool).
    - Sandbox client credentials through M35.
    - Then the FHIR R4 facade.

## 6. What could not be verified

- **clinical-core routes.** These are counted from regular expressions in the handlers, and methods are inferred from the dispatch code. The ~333 total and ~36 uncovered are estimates, about ±5. The arrivals handler is the least certain. Lab, nursing, imaging, ADT, beds and registry were not checked route by route; their existing parity tests were trusted.
- **Route-to-contract matching** is by method and normalised path only. Parameters, bodies and permissions were not compared. Generic paths (m02 `{collection}`) inflate coverage.
- **Examples** were counted at the media-type level (`example`/`examples`). Examples inside schemas were not counted.
- **Runtime behaviour.** Response bodies, headers and error payloads were read from source only. No service was started, and no demo or live system was called.
- **CI results.** GitHub Actions results were not read. "Path-filtered" describes the triggers, not whether recent PRs actually ran the checks. Whether `m03-triage-to-consultation.yml` passes on main today is unknown.
- **Web BFF.** Whether the web BFF proxies pass error bodies and headers through unchanged was not checked. This matters for step 9.
- **Other surfaces.** The deployment-manager routes were not inventoried, and the mobile apps' API use was not examined.
- **Branch.** Numbers are for `origin/main` at `0beb9f31d`. The other session's branch, `claude/workspaces-from-drawings`, was not read.
