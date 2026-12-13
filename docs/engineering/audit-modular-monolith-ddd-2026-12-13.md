# Medicuria backend: modular monolith and DDD audit

Read-only audit of `origin/main` at `0beb9f31d` (13 December 2026), read only through `git show` / `git grep` / `git ls-tree`. Nothing was built, run or changed. This is an engineering assessment. It approves nothing clinically, legally or for production.

Sources read: `AGENTS.md`, `docs/spec/README.md`, `docs/spec/01-architecture.md`, `docs/spec/05-modules/README.md`, `docs/engineering/backend-target-architecture-plan-2026-12-12.md` (sections 1.3, 1.4, 2, phases D and E), `deploy/synthetic/init/db-init.sh`, `deploy/synthetic/init/gen-authority.sh`, `deploy/synthetic/compose*.yaml`, `deploy/production/commissioning/*.sql`, `services/*/db/**`, `services/*/src/main/**`, `services/audit-relay/config/sources.json`, `services/analytics-feed/config/feed-sources.json`.

---

## 0. Verdict in one paragraph

Today Medicuria is **not** a modular monolith. It is about 26 backend deployables (20 Spring services, 2 plain-Java workers, sidecar relays in other images, a Node grant-sync worker, the identity backend inside Next.js) over **21 service databases plus a separate identity PostgreSQL**, wired by at least 25 synchronous HTTP edges and 6 families of **cross-database read grants** that bypass published APIs. Inside the two large services the module boundaries are naming conventions only: clinical-core has package cycles, a 36-table patient merge that writes into every module, a statistics package that reads every module's tables, and shared plumbing hidden in module classes; operations-core puts eight modules in one flat package. There is **no boundary enforcement** of any kind (no ArchUnit, no Spring Modulith, no table-ownership check). DDD quality is mixed: triage has a real immutable aggregate with revision, idempotency and hash-chained audit; registration, medication, dispensing and laboratory are transaction scripts (rules in `*Jdbc` / `*Service` classes next to SQL, plus several hundred database triggers). The good news for a consolidation: every non-clinical service already lives in its own PostgreSQL **schema** (`medicuria_<x>`), restricted runtime roles and FORCE RLS are asserted at init, and every service already has its own outbox and audit table. A consolidation to **6 deployables** with schema-per-module databases is mechanically feasible in small, reversible steps.

---

## 1. Today's topology

### 1.1 Services

Sizes are `src/main` Java only (files are dense; KB is the better measure). "Packages" = distinct Java packages under `src/main/java`. DB = database name in the demo (`deploy/synthetic/init/db-init.sh`, `dir_for`), schema from the service's migrations.

| Service | Modules hosted | Database / schema | Main Java | Pkgs | Migrations |
|---|---|---|---|---|---|
| clinical-core | M01, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12, part M28 (clinical statistics), M04/M07→M26 delivery, dead M02 copy | `clinical_*` / `public` (147 tables) + `m07_nutrition_delivery`, `medicuria_clinical_fence` | 509 files, 2.7 MB | 28 | 208 SQL |
| operations-core | M14, M15, M19, M21, M22, M23, M25, M27, M29, M31, M36, M37, part M28 (ops statistics), casualty board | `operations_*` / `medicuria_operations` | 158 files, 1.5 MB | 7 (95 files in the flat root package) | 107 |
| pharmacy-core (+ `m13-feed-relay` worker in same image) | M13, part M28 | `pharmacy_*` / `medicuria_pharmacy` | 20 files, 206 KB | 1 | 11 |
| scheduling-core | M02 (also owns facility time zone) | `scheduling_*` / `medicuria_schedule` | 133 KB | 1 | 18 |
| hr-payroll-core | M24 | `hr_*` / `medicuria_hr` | 244 KB | 3 | 14 |
| insurance-core | M20 | `insurance_*` / `medicuria_insurance` | 116 KB | 1 | 7 |
| analytics-core | M28 | `analytics_*` / `medicuria_analytics` | 240 KB | 2 | 14 |
| analytics-feed (plain Java worker) | M28 feed | `analytics_feed_*` | 29 KB | 1 | 4 |
| audit-core | M34 | `audit_*` / `medicuria_audit` | 44 KB | 1 | 7 |
| audit-relay (plain Java worker) | M34 relay | `audit_relay_*` | 44 KB | 1 | 4 |
| cell-lifecycle-core | M39 (+ edge gateway, epoch worker) | `fleet_*` / `medicuria_fleet` | 170 KB | 3 | 8 (+ cell-ingress) |
| clinical-content-core | M30 | `content_*` / `medicuria_content` | 164 KB | 2 | 15 |
| integration-management-core | M35 | `integration_*` / `medicuria_integration` | 87 KB | 1 | 12 |
| nutrition-core | M26 | `nutrition_*` / `medicuria_nutrition` | 150 KB | 2 | 8 |
| offline-sync-core | M38 | `offline_*` / `medicuria_offline` | 99 KB | 2 | 8 |
| portal-core | M18 | `portal_*` / `medicuria_portal` | 103 KB | 1 | 10 |
| privacy-core | M32 | `privacy_*` / `medicuria_privacy` | 86 KB | 1 | 9 |
| programmes-core | health programmes, OHN exchange (M35 part) | `programmes_*` / `medicuria_programmes` | 403 KB | 1 | 13 |
| referrals-core | M16 | `referrals_*` / `medicuria_referral` | 115 KB | 1 | 10 |
| reliability-core | M40 | `reliability_*` / `medicuria_reliability` | 189 KB | 2 | 9 |
| specialty-core | M17 | `specialty_*` / `medicuria_specialty` | 157 KB | 2 | 9 |
| staff-signin | M33 sign-in | `medicuria_signin` schema; database not in `db-init.sh` `dir_for` (own DB in the staff-signin overlay; **not verified which instance**) | 83 KB | 1 | 3 |
| identity (SQL + Node) | M33 admin, sessions, break-glass, grants | separate PostgreSQL container in `compose.identity.yaml`, schema `medicuria_identity`; logic in `apps/web/lib/identity-*` (Next.js, per the plan) | 0 Java; 3 `.mjs` | – | 19 SQL files |
| privacy-client (library) | M32 client | – | 7 KB | 1 | – (used by nutrition-core, referrals-core via build-helper source include, not a Maven dependency) |
| content-client (library) | M30 client | – | 4 KB | 1 | – (**no consumer found** on main) |
| integration | – | – | README only | – | – |

There is **no root Maven reactor**: every service has its own `pom.xml` with `spring-boot-starter-parent` 4.1.2; shared code is copied (plan §1.4: cell placement in 18 services, facility settings/zone in 6–7; `FacilityZones.java` exists separately in analytics, hr, nutrition, operations, pharmacy, portal; an M39 `*_fence` schema migration is copied into each service, e.g. `services/operations-core/db/migration/V159__m39_cell_write_fence.sql`).

Two RLS scope vocabularies coexist: clinical-core policies use `app.tenant_id` / `app.facility_id` (80 migration files), every other service uses `medicuria.cell` / `medicuria.facility` (operations 65 files, others 1–11). pharmacy-core's `Domain.Actor` documents a "tenant is clinical-core's tenant for this actor's cell" mapping (`services/pharmacy-core/src/main/java/org/medicuria/pharmacy/Domain.java`).

### 1.2 Synchronous HTTP edges (service → service)

From compose environment (`deploy/synthetic/compose.e2e.yaml`) and client class headers. Every edge carries its own service token (client credentials, `IssuedServiceToken`, RFC 8693 exchange in `ServiceTokenExchange`).

| From | To | Purpose | Evidence |
|---|---|---|---|
| clinical-core | privacy-core (M32) | consent evidence on reads | `registration/.../M32HttpConsentEvidencePort.java`, `MEDICURIA_M32_BASE_URL` |
| clinical-core | clinical-content-core (M30) | M06 and M08 content | `MEDICURIA_M06_CONTENT_ORIGIN`, `MEDICURIA_M08_CONTENT_ORIGIN` |
| clinical-core | hr-payroll-core (M24) | nursing roster | `M24PublishedRoster.java`, `MEDICURIA_M10_ROSTER_ORIGIN` |
| clinical-core | scheduling-core (M02) | imaging appointments | `M02AppointmentReader.java`, `MEDICURIA_M12_SCHEDULING_ORIGIN` |
| clinical-core | operations-core | M06/M11 alerts to M37, M06 devices (M36), M27 mortality reference, M19 payment clearance per queue read | `MEDICURIA_M06_ALERTS_ORIGIN`, `..._M11_ALERTS_ORIGIN`, `..._M06_DEVICES_ORIGIN`, `MortalityReferenceClient.java`, `triage/TriagePaymentClearance.java` |
| clinical-core image, worker `m07-nutrition-delivery` | nutrition-core, privacy-core | allergy/diet and stay context to M26 | `events/nutrition/NutritionDeliveryHttp.java` |
| pharmacy-core | clinical-core (M08) | release ticket | `HttpReleaseAuthority.java`, `MEDICURIA_M13_M08_BASE_URL` |
| operations-core | scheduling-core | on-duty roster for M37 | `OnDutyRoster.java`, `MEDICURIA_OPS_NOTIFY_ROSTERURL` |
| operations-core (mortuary) | clinical-core (M01) | identity status | `mortuary/M01HttpPatientIdentityGate.java` |
| insurance-core | operations-core (M19) | billing ledger | `HttpBillingLedgerAdapter.java` |
| insurance-core | programmes-core | claims relay | `ClaimProgrammesRelay.java` |
| programmes-core | clinical-core (M11), operations-core (M19, M37) | owner records, ledger reads, certificate alerts | `OwnerRecords.java`, `LedgerReads.java`, `CertificateAlerts.java` |
| programmes-core | OHN (external) | Health IDs, exchange | `OhnClient.java` |
| reliability-core | operations-core (M37) | backup alerts | `BackupAlerts.java`, `MEDICURIA_RELIABILITY_NOTIFY_ORIGIN` |
| scheduling-core | hr-payroll-core (M24) | roster sync | `M24RosterSync.java` |
| analytics, hr, nutrition, operations, pharmacy, portal | scheduling-core (M02) | facility time zone (polling copies) | `*/FacilityZones.java` |
| nutrition-core, referrals-core | privacy-core | consent gate | `services/privacy-client/.../PrivacyGate.java` |
| analytics-feed | analytics-core | events | `Feed.java` |
| audit-relay | audit-core | audit evidence | `Http.java` |
| cell-lifecycle-core | edge / control plane | fleet | `GatewayControlPlaneHttpClient.java`, `CellEdgeForwarder.java` |
| web (BFF) | all 19 HTTP services | proxy | `compose.e2e.yaml` `MEDICURIA_*_API_ORIGIN` |

### 1.3 Cross-database reads and writes ("source authority" grants)

These are the boundary breaches at the data level. All are read-only column grants to a dedicated NOINHERIT login, applied after migrations by `db-init.sh`.

| Grant file | Login | Reads (database → tables) |
|---|---|---|
| `services/operations-core/db/source-authority/clinical__m19_capture.sql` | `medicuria_m19_capture_reader` (operations-core billing) | clinical DB: `clinical_outbox`, `lab_orders`, `lab_order_items`, `imaging_requests`, `consultation_queue_entries`, `consultation_points`, `bed_assignments`, `ward_beds`, `ward_units`, `patient_registration_demographics` (legal_name), `medicuria_triage_secure_outbox_quarantine` |
| `services/operations-core/db/source-authority/clinical__m19_inpatient_folios.sql` | same | clinical DB: `bed_assignments`, `ward_beds`, `ward_bed_markers`, `ward_rounds`, `medication_dose_records` |
| `services/operations-core/db/source-authority/pharmacy__m19_capture.sql` | same | pharmacy DB: `medicuria_pharmacy.handovers`, `medicuria_pharmacy.dispenses` |
| printed by `pharmacy-core ... feed-relay source-authority` (`gen-authority.sh` `m13-feed`) | m13 feed relay | clinical DB: `clinical_outbox`, `medication_orders`, M08 order versions, `patient_registration_demographics` (legal_name) |
| `deploy/production/commissioning/m07_nutrition_delivery.sql`, `m04_nutrition_context_delivery.sql` | `medicuria_nutrition_relay` → `medicuria_nutrition_delivery` | clinical DB: outbox and `m07_nutrition_delivery.*` projection; **INSERT** into receipts |
| printed by `audit-relay source-authority` for each entry of `services/audit-relay/config/sources.json` | audit relay login | the audit table of **every** service database (36 sources) |
| printed by `analytics-feed source-authority` for `services/analytics-feed/config/feed-sources.json` | feed login | the outbox of 19 schemas |
| `services/identity/sync/*.mjs` (Node) with `operations_workforce_grants_sync_authority_v1.sql` | `medicuria_operations_grant_sync`, `medicuria_clinical_grant_sync` | identity DB → **writes** `workforce_grants` in operations and clinical DBs |
| `medicuria_backup_reader` (`db-init.sh`) | BYPASSRLS + `pg_read_all_data` | every database (M40 backup; legitimate, operational) |

The audit-relay and analytics-feed readers are a deliberate CDC-style pattern (outbox/audit tables are effectively published). The **billing capture** and **m13 feed** grants read write-model tables of another context, which architecture §4 and plan §1.4 call a breach. `operations-core` `billing/FolioCaptureWorker.java` also reads `m14_cases`/`m14_audit_events` of M14 directly (same database, different module).

### 1.4 Dependency list (who depends on whom)

```
web BFF ──HTTP──> every HTTP service
clinical-core ──HTTP──> privacy, content, hr, scheduling, operations(M19,M27,M36,M37), nutrition(worker)
pharmacy-core ──HTTP──> clinical-core(M08)          pharmacy feed-relay ──DB-read──> clinical DB
operations-core ──HTTP──> scheduling, clinical-core(M01)   billing ──DB-read──> clinical DB, pharmacy DB
insurance-core ──HTTP──> operations(M19), programmes
programmes-core ──HTTP──> clinical(M11), operations(M19,M37), OHN
reliability-core ──HTTP──> operations(M37)
scheduling-core ──HTTP──> hr
analytics/hr/nutrition/operations/pharmacy/portal ──HTTP(poll)──> scheduling (time zone)
nutrition, referrals ──HTTP──> privacy
analytics-feed ──DB-read──> 19 outboxes ──HTTP──> analytics-core
audit-relay ──DB-read──> 36 audit tables ──HTTP──> audit-core
identity grant sync (Node) ──DB-write──> operations DB, clinical DB
clinical worker m07-nutrition-delivery ──DB-read clinical──> HTTP nutrition
```

Cycles at service level: clinical ↔ operations (clearance/alerts one way, M01 identity the other), clinical ↔ pharmacy (release one way, DB feed the other), programmes ↔ insurance/operations.

---

## 2. Boundaries inside the large services

### 2.1 clinical-core

Package → module mapping (from module codes in each package): `registration` M01; `triage` M03 + consultation queue; `facility` M04 ADT/beds + M05 diagnoses + practitioners; `longitudinal` M04/M05/M06 clinical case core and notes; `observation` M06; `allergy` M07; `medication` M08; `doseadministration` M09; `nursing` M10; `laboratory` M11; `imaging` M12; `safety` shared per-patient safety state (M07/M08/M09); `statistics` M28; `events`, `events/nutrition` outbox and M26 delivery; `security`, `http`, `persistence`, `boot`, `production` infrastructure; `scheduling` (79 files) a legacy M02 copy.

Cross-package imports (count of import lines, `src/main`): 

- `triage` → security 32, http 19, safety 11, facility 10, **registration 9**, events 5, **longitudinal 5**
- `facility` → security 29, http 12, **registration 7**, events 4, **longitudinal 4**
- `longitudinal` → **observation 8**, facility 6, registration 1
- `observation` → **longitudinal 4**, medication 1, registration 1
- `registration` → **longitudinal 3**, events 4, safety 4
- `doseadministration` → **medication 5**, safety 10
- `production` (composition root) → every module (expected)

Concrete violations:

1. **Package cycles**: `longitudinal ↔ observation`, `longitudinal ↔ registration`, `facility ↔ registration`, `facility ↔ longitudinal` (the plan names three; the import graph shows four pairs).
2. **Importing another module's HTTP handler**: `org.medicuria.registration.PatientRegistryHttpHandler` imported 10 times and `org.medicuria.longitudinal.LongitudinalHttpHandler` 5 times by other packages; `org.medicuria.facility.BedOccupancyHttpHandler` 2 times. These are adapters, not published APIs.
3. **Shared plumbing inside a module class**: `org.medicuria.facility.BedOccupancyJdbc` is imported by 12 packages (allergy, doseadministration, imaging, laboratory, longitudinal, medication 5, nursing 7, observation, safety, statistics, triage 7); 118 references in total (`Refused`, transaction and JSON helpers). `org.medicuria.facility.ScopedDbTransaction` likewise.
4. **Internals of the encounter core used by other modules**: `import static org.medicuria.longitudinal.ClinicalCaseCore.*` (9 files), `ClinicalCaseCore.Scope/Stage/State/Command`, `LongitudinalInboxSafety.Envelope`, `LongitudinalEnvelopeCrypto`.
5. **SQL touching other modules' tables** (literal table names in Java, by package):
   - `triage/ConsultationPatientFacts.java:51,80` reads `patient_registration_demographics` and `patient_master_index` (M01) directly.
   - `imaging/ImagingJdbc.java:628` joins `patient_registration_demographics` (M01).
   - `triage` references `observations` (8 files) and `encounters`.
   - `registration/PatientMergeReversal.java` hard-codes **36 tables** of other modules (`lab_orders`, `lab_specimens`, `medication_orders`, `medication_order_doses`, `nursing_tasks`, `nursing_care_plans`, `imaging_requests`, `encounter_outcomes`, `admission_consents`, ...), and reads/writes them in one transaction.
   - `statistics` reads `patient_registration_demographics` (8 files), `consultation_queue_entries` (6), `bed_assignments` (5), `ward_beds` (4), `lab_orders`, `lab_results`, `imaging_requests`, `observations`, `encounters`.
   - `clinical_outbox` is written by 11 packages (shared table, acceptable as infrastructure if events are tagged by module; today one `delivered_at` per row means one consumer).
6. **Unwired code that blurs the boundaries** (no reference from outside its own package in `src/main`): `scheduling` (79 files, M02 duplicate of scheduling-core; tables quarantined, e.g. `V012__appointment_reservation_quarantine.sql`), `longitudinal/inboxops` (30 files of `Inbox*Fence` classes), `testdeployment` (8 files, only Dockerfiles/pom refer to it), and about 45 one-kilobyte `Review*` classes in `registration` reachable only from `RegistrationReviewAdmission`/`RegistrationReviewPreflight`, which nothing else references. Per AGENTS.md nothing may disappear without the owner; these should be listed for an owner decision, not deleted by an agent.
7. All 147 clinical tables live in schema `public`; there is no per-module schema or per-module role, so nothing at the database level separates M01 from M11.

### 2.2 operations-core

- Root package `org.medicuria.operations` holds 95 files for **eight modules**: M14 (`M14*`), M21 (`Procurement*`), M22 (`StockControl*`), M23 (`Maintenance*`), M25 (`Transport*`), M29 (`Facility*`, `M29*`, `HospitalAreas*`), M31 (`Document*`, `M31*`, signing), M37 (`Notification*`), plus casualty board, emergency status, integration connectors. Only M15 (`blood`), M19 (`billing`), M27 (`mortuary`), M36 (`devices`) and ops statistics have sub-packages.
- Sub-packages depend on the root and on `domain.OperationWorkflow` / `domain.WorkflowViolation` (a shared kernel; billing imports `OperationWorkflow` 20 times). `domain` also holds module-specific rules (`StockLedger`, `StockClassGuard`, `MaintenanceRules`, `M31TemplateDefinitions`), so the "kernel" is mixed with module internals.
- Shared tables across modules: `medicuria_operations.items`, `outbox`, `audit_events`, `command_idempotency` (`V004__seven_domain_records.sql`); `workforce_grants` written by the identity Node sync and read by blood, mortuary, statistics, billing.
- Concrete SQL violation inside the database: `billing/FolioCaptureWorker.java:159-160` reads `medicuria_operations.m14_audit_events` and `m14_cases` (M14 tables) for charge capture.
- M15 blood bank keeps its own `blood_lab_results`, which is the correct pattern (a local copy), but how it is filled was not traced.

### 2.3 Other services

Single-package services (pharmacy, scheduling, insurance, portal, privacy, programmes, referrals) are one bounded context each, which is fine; their internal layering is flat (`Api`, `*Service` with SQL, `Domain` with types).

### 2.4 Boundary enforcement

None found. No `archunit`, `spring-modulith`, `jmolecules` or `jdepend` in any `pom.xml`; no `*Arch*`/`*Boundary*`/`*Cycle*` test under `services/`; no tool under `tools/` that checks table ownership, cross-database grants or package cycles (only `tools/dependency_compatibility.py`, `dependency_release_gate.py`, `verify_module_acceptance.py`, which are about library versions and acceptance registers). The only structural guard is `services/audit-relay/.../SourceRegistryCoverageTest` (every audit table is mapped or excluded) and the FORCE RLS / restricted-role assertions in `db-init.sh` and `force-rls-check.sh`. The plan lists ArchUnit as open owner decision D3.

---

## 3. DDD quality in four core contexts

| Context | Aggregate in domain layer? | Where the rules are | Assessment |
|---|---|---|---|
| **M03 triage** (`clinical-core/triage`) | Yes. `TriageCase` is an immutable aggregate with `Stage`, revision, `Observation` and `Change` value objects, genesis anchor and hash chain (`TriageAudit`). `TriageMutation.change` enforces expected revision, duplicate command id, actor match, audit integrity. | Stage preconditions are passed in as lambdas from services (`d.require(Stage.ASSESSING)` in `TriageAssessmentService`, `TriagePriorityService`), so the transition table is spread over services, not owned by the aggregate. Authorization (`TriageAuthorization.require`) is inside the domain mutation. Free-text `metadata` map carries domain facts (`attestedBy`, `prioritySignerOverride`). | Best of the four. Move the transition rules into `TriageCase` methods (`assess`, `sign`, `prioritize`), keep authorization in the application layer, replace metadata keys with typed fields. |
| **M01 registration** (`clinical-core/registration`) | Partly. `RegistrationDraft` is a value object with `AdministrativeSex` (male/female only, null = not recorded), `BirthInformation`. No patient aggregate. | Rules live in `PatientIdentityJdbc` (29 KB, e.g. line 146 `administrative_sex_required`) and `PatientAttributeService` (25 KB) next to SQL; the database enforces sex values (`V211`, `V505`). Merge rules know 36 foreign tables. About 45 micro `Review*Fence` classes (mostly unreferenced). | Transaction script with good value objects. A `Patient` aggregate (identity status, demographics revision, merge state) and a "patient data holder" port per module for merge are the obvious steps (plan phase E2). |
| **M08 prescribing / M09 administration / M13 dispensing** | No. `MedicationModel` is value types and shape validation (0 SQL, 13 throws); the lifecycle `TRANSITIONS` set is declared there but enforced in `MedicationJdbc` (50 KB, 37 SQL statements, 40 throws) and `MedicationRelease` (15 SQL). `DoseAdministrationModel` has 2 throws; `DoseAdministrationJdbc` 65 KB, 46 SQL, 86 throws. pharmacy-core `Domain.java` holds permissions and error types only; `DispenseService` 40 KB with 57 SQL. | In `*Jdbc`/`*Service` classes plus database triggers (clinical-core 161 `CREATE TRIGGER`, pharmacy-core 25). The per-patient safety lock (`safety/PatientSafetyState`) is a real cross-module invariant holder. | Transaction scripts with strong database backstops. Safety rules are well protected, but not in an aggregate; any refactor must keep the DB triggers as the second line (AGENTS.md §4). |
| **M11 laboratory** | No. `LabKernel` holds helpers; `LabOrderService` (31 KB, 42 SQL, 38 throws) and `LabResultService` (18 KB, 19 SQL, 31 throws) mix SQL and rules. | Service + SQL + triggers. | Transaction script. Verified results are append-only by DB rule. |

**Ubiquitous language.**
- Class names use module codes instead of domain terms: `M30Content`, `M24PublishedRoster`, `M02AppointmentReader`, `M01HttpPatientIdentityGate`, `M14Service`, `M29InForceService`. The language of the domain is in comments, not in types.
- Overlapping terms for the visit concept: `encounter` (433 occurrences in `src/main`), `visit` (118), `stay` (127), `episode` (65), plus `ClinicalCaseCore` and `TriageCase`. No glossary maps them.
- Patient reference: `patient_id` in clinical-core vs `patient_ref` (221) and `subject` (218) elsewhere.
- Scope: `tenant` (clinical-core) vs `cell` (everyone else).
- Event names: plan §1.3 records clinical-content-core emitting `m26.*` (nutrition's prefix); there is no event catalogue.
- "Fence", "gate", "authority", "proof", "evidence" are used as infrastructure vocabulary across all modules, which obscures the clinical language.

---

## 4. Target modular-monolith shape

### 4.1 Principles kept
One transaction per module command with audit and outbox in it; FORCE RLS on every table; restricted NON-OWNER NOBYPASSRLS runtime roles; plain SQL migrations; outbox + inbox for every cross-module durable hand-off (also in-process); synchronous published API calls only for point-in-time decisions (consent, content lookup, existence, bedside verification), exactly as `docs/spec/01-architecture.md` §6 says.

### 4.2 Deployables (6 Java applications + web BFF + PostgreSQL)

| # | Deployable | Modules (today's service → module) | Why this grouping |
|---|---|---|---|
| D1 | **clinical** | clinical-core (M01, M03–M12, clinical statistics), pharmacy-core (M13), scheduling-core (M02), clinical-content-core (M30), privacy-core (M32), referrals-core (M16), specialty-core (M17), nutrition-core (M26), programmes-core (health programmes) | These call each other synchronously today (consent on every read, content for M06/M08, release ticket M13↔M08, time zone, appointments). In-process calls remove per-patient HTTP and token exchange on the triage queue and make the cross-DB feeds unnecessary. clinical-core keeps its single-transaction core for linked safety decisions (architecture §2). |
| D2 | **operations** | operations-core (M14, M15, M19, M21–M23, M25, M27, M29, M31, M36, M37), insurance-core (M20), hr-payroll-core (M24), analytics-core + analytics-feed (M28) | Business and support domains with their own release cadence and failure modes (payroll runs, reports, stock); a stuck report or payroll run never takes clinical down. M20↔M19 HTTP becomes in-process. Later option: move M14, M15, M36 (clinical contexts living in operations-core today) to D1 once events replace their direct reads. |
| D3 | **identity** | staff-signin, M33 administration (moved out of Next.js per decision D2), grant publication (replaces the Node sync) | Credential store, PIN hashes, token signing keys: smallest possible attack surface and separate secrets. |
| D4 | **evidence** | audit-core + audit-relay (M34) | The audit store must stay independent of the writers it records (tamper evidence; a bug in D1/D2 cannot rewrite it). |
| D5 | **portal** | portal-core (M18) | Patient-facing, internet-exposed, different scaling and threat model; reaches D1 only through published APIs. |
| D6 | **platform** | cell-lifecycle-core (M39), reliability-core (M40), offline-sync-core (M38), integration-management-core (M35 outbound FHIR, partner credentials) | Must keep running when the application deployables are down (backup, failover, fencing, device sync), and holds external connections. |

From about 26 backend processes (plus sidecar workers m07-nutrition-delivery, m13-feed-relay, grant sync, two feed/relay workers) to 6. Workers become scheduled components with database leases inside their deployable.

Alternative noted: D1 and D2 could be one "hospital" deployable on small sites. Recommend keeping two for failure isolation; the module structure makes a later merge or split cheap.

### 4.3 Databases and schemas

- **One database per deployable, one schema per module.** Every non-clinical service already lives in its own schema (`medicuria_pharmacy`, `medicuria_schedule`, `medicuria_content`, `medicuria_privacy`, `medicuria_referral`, `medicuria_specialty`, `medicuria_nutrition`, `medicuria_programmes`, `medicuria_operations`, `medicuria_insurance`, `medicuria_hr`, `medicuria_analytics`, ...), so consolidation is a schema move (`pg_dump --schema` / restore, or logical replication for zero downtime), **not** a table rename.
- clinical-core's 147 `public` tables: phase 1 keep `public` as the "clinical core" schema and declare per-module table ownership in a registry; phase 2 (optional) `ALTER TABLE ... SET SCHEMA clinical_<module>` with `search_path` per module, one module at a time.
- Keep audit-core's database separate (D4) and identity's separate (D3).
- Migrations: one folder per module, `V###` unique per module, with a per-module history table (today's rule "unique per service" becomes "unique per module"). `registers/migration-sha256-lock.json` keeps protecting merged files.

### 4.4 RLS and runtime roles
- FORCE RLS and policies move with the tables unchanged.
- **One restricted runtime role and one HikariCP pool per former service/module group** inside a deployable. A module's role has privileges only on its own schema plus explicitly granted published views of others. This makes the database itself enforce "never read another module's tables". Within clinical-core's core, keep one role and one connection so linked safety decisions stay in one transaction (this is the only place where several modules share a transaction, as architecture §2 requires).
- Unify the scope settings: a deployable sets both `app.tenant_id/app.facility_id` and `medicuria.cell/medicuria.facility` per connection until the cell↔tenant mapping is one published platform concept; do not rewrite existing policies in the same step.
- Cross-module reads that must remain before events exist become **published views** in a `<module>_published` schema owned by the producing module, granted to the consumer role, listed in the registry with an expiry/issue reference. They replace today's column grants across databases.

### 4.5 Staged migration (smallest safe steps first)

Each step: contract first, failing test, change, parity proof, merge, demo then live deploy with backup (AGENTS.md §3 and §7).

1. **Registry and checks in report mode** (no runtime change): module registry (§5), ArchUnit/table-ownership checks with a baseline of today's violations; CI fails only on new violations.
2. **clinical-core kernel package** (plan E1): move `BedOccupancyJdbc.Refused`, `ScopedDbTransaction`, JSON and connection helpers to `org.medicuria.kernel`; introduce `*.api` packages so modules stop importing other modules' HTTP handlers; break the four cycles. Pure refactor, parity by existing tests.
3. **Shared platform library** as a Maven module (plan E3): cell placement, facility zone/settings, token verification, outbox relay library (plan D1). Introduce a root Maven reactor (aggregator `pom.xml`) with each service as a module; images unchanged.
4. **Fold workers into their owners** (no data move): analytics-feed into analytics-core, m13-feed-relay already in the pharmacy image, m07-nutrition-delivery into clinical-core as a scheduled component, Node grant sync into a Java component (D3 groundwork).
5. **Process merge without data merge**, first D2: run operations-core + insurance-core + hr-payroll-core + analytics-core in one Spring Boot application with **one DataSource per former service** (their existing databases and roles). Replace the M20→M19 HTTP adapter with an in-process adapter behind the same port; keep the HTTP endpoints for the web BFF. Parity test both adapters.
6. **Database consolidation for D2**: move schemas into one `operations` database, keeping roles, policies and migration histories; update `db-init.sh`, the production migrator and `backup/targets.yml`. Restore drill before live.
7. **Same for D1**, in coupling order: pharmacy-core (replace the m13 feed DB grant by an in-database outbox consumer, keep the release ticket semantics), scheduling-core, clinical-content-core, privacy-core (consent stays a synchronous in-process call, decisions still recorded), referrals, specialty, nutrition (the `m07_nutrition_delivery` projection becomes an inbox in the nutrition schema), programmes.
8. **Replace cross-context reads with events** (plan D3.2, D3.3): `m19.clearance.changed` into clinical; billable-service events from clinical and pharmacy into billing; then revoke `medicuria_m19_capture_reader` grants and the `FolioCaptureWorker` read of M14 tables.
9. **Patient merge via module ports** (plan E2): each module registers its patient-held data; remove the 36-table list from `PatientMergeReversal`.
10. **D3 identity** (decision D2) and **D6 platform** consolidation; D4 and D5 stay as they are apart from the shared library.
11. Optional: per-module schemas inside the clinical database; move M14/M15/M36 into D1.

Rollback for steps 5–7: the old images and databases stay deployable until the new deployable has run a full cycle; schema moves are reversible by moving back.

---

## 5. Enforcing it in CI

1. **Module registry** `registers/module-boundaries.json` (one entry per module, built from `registers/module-boundaries.d/` like facility settings): `id`, `deployable`, `javaPackages`, `schema`, `ownedTables` (or prefix rules), `publishedApi` (Java package `..api` and OpenAPI file), `publishedEvents` (event types, schema files), `consumes` (events), `allowedDependencies` (module ids), `publishedViews`, `temporaryExceptions` (with issue number and expiry). Generated summary in `docs/spec/01-architecture.md` or a module doc.
2. **Java dependency rules**, per deployable, as JUnit tests run in GitHub Actions:
   - **ArchUnit** (`com.tngtech.archunit:archunit-junit5`, test scope only; already proposed as decision D3): rules generated from the registry — a module may only depend on its own packages, `kernel`, and the `..api` packages of `allowedDependencies`; `slices().matching("org.medicuria.(*)..").should().beFreeOfCycles()`; no class outside `production`/`boot` may import a `*HttpHandler` of another module. Use `FreezingArchRule` with a committed violation store so today's violations are a baseline that may only shrink.
   - **Spring Modulith** (`spring-modulith-starter-test`, test scope; `spring-modulith-api` for `@ApplicationModule(allowedDependencies=...)` in `package-info.java`) is the Spring-native alternative: `ApplicationModules.of("org.medicuria").verify()` detects cycles and access to non-exposed (internal) types and can render module diagrams. It needs internals moved into sub-packages (today everything sits in the module's base package, so everything would count as exposed) and clinical-core's manual `ProductionCompositionRoot` limits its runtime features; recommend ArchUnit first, Modulith optional later. Both are new dependencies and need the owner's approval (D3). Compatibility of current Spring Modulith/ArchUnit releases with Spring Boot 4.1.2 and Java 25 was **not verified** (no network).
3. **SQL table ownership check** `tools/check_module_table_ownership.py` (Python, no new dependency, same style as `tools/check_hardcoded_settings.py`):
   - parse `CREATE TABLE` in each module's migrations to build table → owner;
   - scan Java string literals per package for `FROM|JOIN|INTO|UPDATE|DELETE FROM <table>`;
   - fail when a package touches a table not owned by its module and not a registered published view or temporary exception;
   - scan every `GRANT` in `db/migration`, `db/runtime-authority`, `db/source-authority`, `deploy/production/commissioning` and worker `source-authority` output, and fail on a cross-module grant not in the registry;
   - baseline file of today's findings (ratchet).
4. **Database privilege test** in the existing PostgreSQL CI lane: after migrations, assert `has_table_privilege(role, table, priv)` matches the registry for every module role (no role reaches another module's schema), plus the existing FORCE RLS and restricted-role assertions.
5. **Event catalogue check**: every event type written to an outbox is declared in the registry with owner and JSON schema; every consumer declares its inbox; prefixes match the owning module (would have caught `m26.*` from M30).
6. **Ubiquitous language lint** (optional, cheap): a glossary file (encounter vs visit vs stay, patient_id vs patient_ref, tenant vs cell) and a check that new public type names do not start with module codes (`M\d\d[A-Z]`).

---

## 6. What could not be verified

- Nothing was executed: no build, test or database run. Import and SQL findings come from text search of `src/main` and may miss fully qualified references without imports, dynamic SQL built from fragments, and SQL in resources.
- Which PostgreSQL instance/database holds `medicuria_signin` (staff-signin) and the live production topology (Helm/`compose.live.yaml` service list, memory per JVM) were not checked in detail.
- The "unwired" packages (`scheduling`, `longitudinal/inboxops`, `testdeployment`, registration `Review*`) were judged by absence of references from other `src/main` packages; reflection or test-only use was not traced.
- How M15's `blood_lab_results` is populated, and whether `LabProgrammeRelay` is now started (plan says it was not), were not traced.
- Library compatibility (Spring Modulith, ArchUnit with Boot 4.1.2 / Java 25) not checked online.
- Production M33 identity code inside `apps/web` was taken from the plan, not re-read.
