# Medicuria backend runtime audit: what still is not Spring Boot

Read-only audit of `origin/main` at `0beb9f31d` (2026-12-13 02:49 UTC). Everything was read through `git grep`, `git show` and `git ls-tree` on that commit; nothing was built or run. Starting point: `docs/engineering/backend-target-architecture-plan-2026-12-12.md` (written at `11336f0dc`) and `docs/engineering/clinical-core-spring-boot-migration.md` §2b.

Since the plan was written: PR 631 has merged (`6dbb603e3`, staff-signin on Spring Boot, JDK server removed), and clinical-core's JDK server start-up has been removed (`d3fccf738`). Nothing else on the plan's runtime list has changed. The audit also found **five processes the plan does not mention**:
- pharmacy `feed-relay` mode;
- the clinical-core nutrition delivery relay (`NutritionDeliveryMain`);
- the cell-lifecycle `cell-epoch-worker` mode;
- the hr-payroll gate witness, which runs on the JDK HTTPS server;
- the Go deployment manager (`medicuriactl` / SEDM), which runs its own HTTP server.

Measures used below:
- **LOC** counts lines under `src/main` (Java) or the whole file, including blank lines and comments.
- **"Real Spring Boot"** has to meet all four: a `SpringApplication` context, Spring MVC handler methods, Spring Security where requests are authenticated, and Spring JDBC on a Boot-managed (Hikari) DataSource.

---

## 1. Backend processes

### 1a. Java services that meet the standard (18)

Each of these has:
- `@SpringBootApplication` plus `SpringApplication.run`;
- `@RestController` classes;
- a `SecurityFilterChain` with an OAuth2 resource server;
- `JdbcClient` or `JdbcTemplate` on the Boot DataSource (Hikari is Boot's default pool);
- `spring-boot-starter-security`, `spring-boot-starter-jdbc` and `spring-boot-starter-webmvc` in its `pom.xml`.

| Service | Entry (file:line) | `@RestController` files / mapping annotations | Security config hits | JDBC hits | LOC |
|---|---|---|---|---|---|
| analytics-core | `services/analytics-core/src/main/java/org/medicuria/analytics/Platform.java:34` | 2 / 72 | 3 | 4 | 3,274 |
| audit-core | `services/audit-core/.../auditcore/AuditPlatform.java:27` | 2 / 17 | 3 | 3 | 819 |
| cell-lifecycle-core (mode `management`) | `services/cell-lifecycle-core/.../fleet/Platform.java:39-43` | 4 / 42 | 6 | 6 | 2,775 |
| clinical-content-core | `.../content/Platform.java:34` | 2 / 57 | 3 | 3 | 2,494 |
| hr-payroll-core | `.../hr/Platform.java:34` | 2 / 94 | 3 | 4 | 3,392 |
| insurance-core | `.../insurance/InsuranceApplication.java:23` | 2 / 32 | 3 | 8 | 1,612 |
| integration-management-core | `.../integrationmanagement/IntegrationApplication.java:25` | 2 / 22 | 3 | 6 | 1,609 |
| nutrition-core | `.../nutrition/Platform.java:34` | 2 / 41 | 3 | 5 | 2,360 |
| offline-sync-core | `.../offline/Platform.java:34` | 2 / 37 | 3 | 3 | 1,350 |
| operations-core | `.../operations/OperationsApplication.java:9` | 43 / 418 | 9 | 189 | 21,141 |
| pharmacy-core (web mode) | `.../pharmacy/Platform.java:35-39` | 3 / 42 | 3 | 4 | 2,999 |
| portal-core | `.../portal/PortalPlatform.java:26` | 4 / 55 | 3 | 7 | 1,764 |
| privacy-core | `.../privacy/PrivacyPlatform.java:26` | 3 / 34 | 3 | 13 | 1,495 |
| programmes-core | `.../programmes/Platform.java:35` | 3 / 112 | 3 | 3 | 5,175 |
| referrals-core | `.../referrals/ReferralApplication.java:23` | 4 / 26 | 3 | 20 | 1,780 |
| reliability-core | `.../reliability/Platform.java:35` | 2 / 51 | 3 | 3 | 2,712 |
| scheduling-core | `.../scheduling/SchedulingApplication.java:25` | 3 / 40 | 3 | 8 | 2,072 |
| specialty-core | `.../specialty/SpecialtyApplication.java:25` | 3 / 23 | 3 | 10 | 2,052 |

Raw `DriverManager` connections inside these otherwise compliant services (no pool, not Spring JDBC):
- **operations-core:** `operations/billing/ChargeCaptureWorker.java:94` and `operations/billing/FolioCaptureWorker.java:85`. Both open connections to the **clinical and pharmacy databases**, which are the cross-database billing reads the plan wants removed.
- **reliability-core:** `reliability/BackupConfig.java:94,97`. These are the backup reader and restore connections; raw connections are defensible for a backup tool.

`services/content-client` and `services/privacy-client` are libraries, not processes.

### 1b. Processes that do not meet the standard

| # | Process | Where it runs | Runtime | Real Spring Boot? | HTTP style | Spring Security | Pool | LOC |
|---|---|---|---|---|---|---|---|---|
| 1 | **clinical-core** API (`ProductionCompositionRoot.main` → `ClinicalCoreApplication.serve`) | demo, live, Helm (`Dockerfile.production:17`) | Java 25, Spring Boot 4.1.2 hosting Tomcat only | **Partial.** `ClinicalCoreApplication.java:57` is a Boot app, but lines 59-75 exclude `DispatcherServletAutoConfiguration`, `WebMvcAutoConfiguration`, Jackson and others. One `LegacyHandlerServlet` is mapped to `/*` (`boot/LegacyHandlerServlet.java:21-47`) | **Legacy.** 36 `com.sun.net.httpserver.HttpHandler` classes behind `ProductionRouter` (`production/ProductionCompositionRoot.java:366-403`); 0 `@RestController` | **No.** No security starter in `pom.xml`. Tokens are checked by its own `PinnedJwksVerifier`, `BearerAdmission` and `TrustedSessionAdmission` | **HikariCP, hand-wired:** `persistence/PooledDataSource.java:30-44`, called from `ProductionCompositionRoot.java:528-535`. No Spring JDBC (0 `JdbcClient`/`JdbcTemplate`) | 37,375 Java (509 files) |
| 1a | clinical-core in-process relays (outbox, lab alerts, critical observations, proof revocation, OHN merge, queue-call, eligibility loop) | same process | Plain executor threads started in `assembleAndStartWorkers` (`ProductionCompositionRoot.java:~485-499`), not Spring beans or `@Scheduled` | No | — | — | Hikari, via the above | in package sizes |
| 2 | **m07-nutrition-delivery** (`org.medicuria.events.nutrition.NutritionDeliveryMain`) | demo (`deploy/synthetic/compose.e2e.yaml:305`), Helm CronJob (`chart/.../templates/nutrition-delivery.yaml:35`) | Plain Java `main` in the clinical-core image (`NutritionDeliveryMain.java:86`) | **No** | none (client only) | No | **None:** `DriverManager.getConnection` (`NutritionDeliveryMain.java:52`) | 648 |
| 3 | **staff-signin** (`SignInMain`) | demo, live (`compose.staff-signin.yaml`). **Not** in the Helm chart or `deploy/production/images/images.json` | Java 25, Spring Boot 4.1.2 | **Partial.** `@SpringBootConfiguration` + `@EnableAutoConfiguration` (`SignInApplication.java:29-33`). One `@Controller` with `@GetMapping`/`@PostMapping` (`SignInController.java:15-45`), but every method hands the raw servlet request to `SignInServer.serve`, which writes the whole response | Spring MVC mappings, hand-written bodies | **No.** No security starter in `pom.xml`. `/internal/redeem` checks its secret inside `SignInServer` | **None:** `DriverManager.getConnection` (`SignInMain.java:22`); no `spring-boot-starter-jdbc` | 1,508 |
| 4 | **analytics-feed** worker (`FeedMain`) | demo, Helm `workers.yaml` | Plain Java `main` (`FeedMain.java:28`). Its pom pulls in webmvc, jdbc, security and oauth2 starters it never uses | **No** (Spring is on the classpath only) | none | No | **None:** `FeedMain.java:26` `DriverManager` | 452 |
| 5 | **audit-relay** worker (`RelayMain`) | demo, Helm `workers.yaml` | Plain Java `main` (`RelayMain.java:32`), same unused starters | **No** | none | No | **None:** `RelayMain.java:30` | 692 |
| 6 | **m13-feed-relay** (pharmacy-core `feed-relay` mode) | demo (`compose.e2e.yaml:334-352`), demo authority generation (`init/gen-authority.sh:19`). Not in Helm | Plain Java. `pharmacy/Platform.java:38` branches before Spring starts ("same image, no Spring context") | **No** | none | No | **None:** `FeedRelayMain.java:30` | 74 + `FeedRelay.java` |
| 7 | cell-lifecycle-core mode `cell-epoch-worker` | **Not deployed** by any compose file or chart on main (`MEDICURIA_FLEET_PROCESS_MODE` is set nowhere) | Plain Java (`fleet/Platform.java:44`) | No | none | No | `DriverManager` (`CellEpochWorker.java:56`) | 139 |
| 7b | cell-lifecycle-core mode `edge` (`EdgeGatewayApp`) | Not set in any compose file; the Helm schema has an `edge` block (`values.schema.json:814`) | Spring Boot, `DataSourceAutoConfiguration` excluded (`EdgeGatewayApp.java:43`) | Yes for HTTP; it has no database | `@RestController` | yes (counted in 1a) | n/a | in 2,775 |
| 8 | **hr-payroll gate witness** (`org.medicuria.hr.gate.GateWitness`) | Hospital-LAN device, built by hand (`docs/deployment/M24_GATE_ATTENDANCE.md:36`) | Plain Java, **JDK `HttpsServer`** (`GateWitness.java:3,118`) | **No** | JDK handler | No (challenge signing only) | no database | 187 |
| 9 | **Demo OIDC issuer** (`deploy/synthetic/oidc-issuer/Issuer.java`) | demo **and live**. Live is the synthetic stack plus `compose.live.yaml`, and staff sign-in redeems through it (`Issuer.java:255-271`) | Single-file Java, **JDK `HttpsServer`** (`Issuer.java:1-3,388`) | **No** | JDK handler | No | no database (in-memory) | 448 |
| 10 | **web (Next.js BFF)** | demo, live, Helm | Node, `next start` | n/a (front end) | Next route handlers | n/a | **`pg.Pool` ×2** in routes, plus **3 role pools** in production (section 2) | see section 2 |
| 11 | **M33 workforce-grant sync** (`services/identity/sync/workforce_grant_sync_main.mjs`) | Helm only (`templates/grant-sync.yaml:32-33`, web image, `node`) | **Node** | No | none | No | `pg.Client` (`workforce_grant_sync_main.mjs:63`) | 245 (main + feed_sync) |
| 12 | M33 web check (`services/identity/sync/m33_web_check.mjs`) | Operator commissioning step (`deploy/production/M33_AUTHORITY_COMMISSIONING.md`, `preflight/README.md`) | Node | No | none | No | `pg.Client` (`:38`) | 64 |
| 13 | tls-edge (`deploy/synthetic/e2e/tls-edge.mjs`) | demo and live (`compose.live.yaml` binds it) | Node `https.createServer` | No | reverse proxy only: routes by host, no data, no rules | n/a | n/a | 52 + edge-routes |
| 14 | Demo helpers: `clinical-peer-tokens`, `m37-roster-token`, `m37-seed` (`compose.e2e.yaml`), `seed-m37-routing.mjs` | demo and live start-up, one-shot | Node | No | client only; `m37-seed` writes through the real APIs, never SQL (`seed-m37-routing.mjs:1-6,28-37`) | — | — | 197 |
| 15 | **SEDM deployment manager** (`tools/deployment-manager`, `medicuriactl`) | Hospital installer, upgrade and recovery host | **Go 1.27** | No | `net/http` server (`internal/cli/cli.go:356-358`) | No | `os/exec` to `psql` (`internal/sedm/database.go`) | 5,244 Go (excluding tests) |
| 16 | Installer preview UI server (`apps/deployment-manager/server.mjs`) | Loopback by default | Node `http.createServer` | No | — | — | — | small |
| 17 | migrator image (`deploy/production/images/migrator`) | Helm job | `postgres:18.6` + `sh`/`psql` | n/a, a database tool | — | — | — | shell |
| 18 | Third-party processes: PostgreSQL, Patroni/etcd/haproxy (`deploy/synthetic/ha/Dockerfile`), Orthanc/OHIF/Caddy (`deploy/pacs`) | demo or hospital | vendor software | out of scope | | | | |

Python is not a running process in compose or Helm; the only Python is in `compose.ha.yaml` health checks. Python and Ansible appear only as installer and packaging tools (`deploy/installer/redfish_inventory.py`, `deploy/provisioning`, `tools/deployment-manager/packaging/*.py`, `inventory/scan.py`). There is no OIDC issuer in the production chart or the image list. Production expects an external issuer, while the owner's decision is "no Keycloak", so there is **no production staff token issuer in the repository**. The demo issuer is the only one, and it also serves live.

**By process count**, counting only processes deployed in Java: 18 of 24 Java processes meet the standard. Not meeting it:
- clinical-core (partial);
- staff-signin (partial);
- nutrition-delivery;
- analytics-feed;
- audit-relay;
- m13-feed-relay.

On top of these come Issuer.java (Java, demo and live) and the Node and Go processes in rows 10-16.

---

## 2. Database access and business rules in `apps/web` and `packages/`

### 2a. Database connections (Node `pg`)

`apps/web/package.json:20` depends on `"pg": "8.23.1"`.

**Code that opens connections:**

| File | What it does |
|---|---|
| `apps/web/app/api/identity-and-access/grant-admin/[...segments]/route.ts:3,24-30` | `new pg.Pool` on `MEDICURIA_IDENTITY_ADMIN_DATABASE_URL`. M33 grant administration API: request, approve and revoke workforce grants through `lib/identity-and-access/grant-admin-service.mjs` (116 lines, 13 SQL statements) |
| `apps/web/app/api/identity-and-access/screens/[...segments]/route.ts:3,25-31` | `new pg.Pool`. M33 screens API (accounts, privileges, sessions, job roles, break-glass) through `lib/identity-and-access/screens-service.mjs` (169 lines, 22 SQL statements). Used on demo and live (`deploy/synthetic/compose.identity.yaml`) |
| `apps/web/lib/identity-production-sql.mjs:43-75` and `lib/staff-identity-production-startup.mjs:13,20` | Called from `apps/web/instrumentation.ts:11` at server start. Opens **3 TLS role pools**: replay (`MEDICURIA_IDENTITY_REPLAY_DSN`), session (`..._SESSION_DSN`) and audit (`..._AUDIT_DSN`). Production Helm passes these (`chart/.../templates/web.yaml:11`); demo and live do not set them |

**SQL modules that run on those pools (no connections of their own):**

| File | Lines | What it does |
|---|---|---|
| `apps/web/lib/oidc-replay-postgres.mjs` | 53 | OIDC state and nonce one-use replay store |
| `apps/web/lib/postgres-staff-session-store.mjs` | 93 | Encrypted staff session store |
| `apps/web/lib/identity-security-audit.mjs` | 52 | Staff security audit writes |
| `apps/web/lib/identity-attested-db-query.mjs` | 123 | Checks the connection role on every query |
| `apps/web/lib/identity-db-role-verification.mjs` | 59 | Role checks at start-up |
| `apps/web/lib/identity-db-schema-policies.mjs` | 103 | Row-level security policy checks at start-up |
| `apps/web/lib/identity-sql-contracts.mjs` | 94 | SQL statement contracts |
| `apps/web/lib/expired-staff-session-janitor.mjs` | 39 | Deletes expired sessions. **No caller was found on main**, so it is either dead or wired somewhere this audit missed |

In total, about 1,000 lines of web code issue SQL. The SQL functions they call are in `services/identity/db/*.sql` (20 files). **No SQL or `pg` use was found in `packages/`.** The other 100 `route.ts` files are thin delegates or proxies (102 route files in total).

### 2b. Business rules beyond proxying

1. **M33 identity administration** (maker-checker on grants, break-glass, job roles): `lib/identity-and-access/*-service.mjs` and `*-http.mjs`. The SQL functions enforce authority, but request shaping and identity resolution happen in Node.
2. **Staff login, OIDC and session backend:** about 30 `lib/oidc-*`, `lib/staff-*` and `lib/identity-*` modules, about 2,500 lines. Plan decision D2 allows the login and session cookie to stay in the BFF. The SQL stores (replay, session, audit) are still SQL in the web app.
3. **Clinical score in the browser:** `apps/web/lib/triage-news.mjs` (62 lines) computes the NEWS2 total, band and response. Comments at lines 1-10 say it is display-only, but by owner decision it drives the escalation prompt. It is used by `components/triage/QueueTriageRecord.tsx:6`. The server computes NEWS2 only for the ward board (`facility/WardBoardJdbc.java`, `BedOccupancyHttpHandler.java`), not for triage. `lib/triage-vitals.mjs` holds the plausible-range checks and BMI; it says the server re-validates.
4. **Authorization policies copied into the BFF:**
   - `lib/staff-role-capability-policy.mjs` (47 lines): the hospital role and capability ceiling;
   - `lib/triage-connected.mjs:7-`: a `TRIAGE_ACTIONS` capability map that copies `TriageAuthenticatedCommandGateway`;
   - `lib/patient-disclosure-authorization.mjs` and `lib/encounter-disclosure-authorization.mjs`: these ask the cell for a decision, which is correct, but the policy gate lives in Node.
5. **Demo fake backend:** `apps/web/lib/synthetic-preview/` has about 7,930 lines:
   - `backend.mjs` 2,527;
   - `m19-state.mjs` 3,585;
   - `ward-state.mjs` 1,024;
   - `oidc.mjs` 498;
   - `identity-and-access.mjs` 275.

   It is installed by `instrumentation.ts:9` and `lib/operations-auth.ts:4`, and gated on `MEDICURIA_SYNTHETIC_IN_PROCESS=true` (`synthetic-preview/oidc.mjs:16`). It is a second implementation of service behaviour (plan decision D5).

---

## 3. clinical-core in detail

**Counts:**
- **0** Spring MVC controllers: no `@RestController` or `@Controller` in `src/main`.
- **36** endpoint handler classes on the legacy `HttpHandler` path. They are mounted as 36 routes, plus one `health` lambda, in `ProductionCompositionRoot.java:366-403` (37 router entries).
- **48** `src/main` files still import `com.sun.net.httpserver`; 47 of them are outside `testdeployment`.
- **Plumbing on the legacy path:**
  - `boot/LegacyHandlerServlet.java`;
  - `boot/ServletHttpExchange.java`;
  - `boot/PrefixRouter.java`, used by the synthetic root;
  - `production/ProductionRouter.java`;
  - `http/ClinicalHttpGateway.java`.

**Handlers by module (lines in brackets):**
- **triage (12 classes, 12 routes including emergency intake):**
  - `ConsultationArrivalHttpHandler` (383)
  - `ConsultationHttpHandler` (327)
  - `ConsultationPatientSummaryHttpHandler` (115)
  - `EmergencyIntakeHttpHandler` (82)
  - `QueueCallHttpHandler` (128)
  - `TriageAcuityPolicyHttpHandler` (163)
  - `TriageCommandHttpHandler` (124)
  - `TriageFacilityQueueHttpHandler` (197)
  - `TriageIntakeHttpHandler` (70)
  - `TriageQueueAnnotationHttpHandler` (82)
  - `TriageReadHttpHandler` (142)
  - `TriageWorklistHttpHandler` (85)
- **longitudinal (4):**
  - `LongitudinalHttpHandler` (219)
  - `EncounterProvisioningHttpHandler` (65)
  - `EncounterWorklistHttpHandler` (117)
  - `NoteSignatureWorklistHttpHandler` (76)
- **facility (6):**
  - `AdtWorkflowHttpHandler` (141)
  - `AttachmentAuthorityHttpHandler` (141)
  - `BedOccupancyHttpHandler` (221)
  - `DiagnosisHttpHandler` (132)
  - `NurseShiftAssignmentHttpHandler` (119)
  - `PractitionerRegistryHttpHandler` (102)
- **registration (3):**
  - `PatientRegistryHttpHandler` (303)
  - `PatientAttributeHttpHandler` (128)
  - `IdentityExtensionStubHttpHandler` (48)
- **Clinical modules (one handler each unless noted):**
  - `AllergyHttpHandler` (204)
  - `DoseAdministrationHttpHandler` (198)
  - `MedicationHttpHandler` (186)
  - `LabHttpHandler` (325)
  - `ImagingHttpHandler` (231) and `ImagingViewerGate` (182)
  - `NursingHttpHandler` (245)
  - `ObservationGovernanceHttpHandler` (262)
- **Other:**
  - `StatisticsHttpHandler` (164)
  - `production/StaffCellHttpHandler` (145)
  - `workflowrules/WorkflowRulesHttpHandler` (92)

In total, about 6,900 lines of handler code sit on top of about 30k lines of domain and JDBC code.

**Status against the migration guide** (`docs/engineering/clinical-core-spring-boot-migration.md:69-71`):
- Stage 3 (Spring host) and stage 6a (JDK server removed) are **done**.
- Stage 4 (handlers to controllers), stage 6b (adapter removal) and B4 (Spring Security) are **not started**.

**Other findings in clinical-core:**
- **`LabProgrammeRelay` is built but never started in production.** It is assigned at `ProductionCompositionRoot.java:415` and put in the `Assembly` record at :422, but `assembleAndStartWorkers` (about :485-499) starts every relay except `laboratoryProgrammes`. The synthetic root does start it (`SyntheticTestCompositionRoot.java:332`). This bug is still open from the plan.
- **The `org.medicuria.scheduling` package** (79 files, 1,468 lines) is referenced by **no other clinical-core package**. It is a dead copy; scheduling-core is the live service.
- `events/ClinicalOutboxDispatcher` is used by the relays, so it is not dead. I could not confirm the plan's "never-started dispatchers" claim class by class.

---

## 4. Ordered migration list, smallest safe steps first

Sizes: XS under half a day, S 1-2 days, M about a week, L several weeks.

1. **Start `LabProgrammeRelay` in production** (XS). One line in `assembleAndStartWorkers`, plus a test. This is a correctness bug, not a migration step, but it touches the same file every later step edits.
2. **Remove the dead clinical-core `scheduling` package** (XS-S). Delete 79 files and check nothing else references them with `grep`. Plan B7.
3. **staff-signin: Hikari plus Spring JDBC** (S). Add `spring-boot-starter-jdbc`, replace `DriverManager` at `SignInMain.java:22` with a Boot DataSource, and keep `CredentialStore.scoped` for the cell `SET`. Parity suite: `SignInHttpPgTest`.
4. **staff-signin: Spring Security** (S). Add a `SecurityFilterChain`:
   - `/internal/redeem` uses a shared-secret filter;
   - the pages stay `permitAll` with the same headers;
   - the response bytes must not change.

   Then add staff-signin to `deploy/production/images/images.json` and a chart template (S).
5. **analytics-feed and audit-relay as Spring Boot non-web apps** (S each). Use `WebApplicationType.NONE`, a `CommandLineRunner` that keeps the `run`, `status` and `source-authority` verbs, a Boot DataSource in place of `FeedMain.java:26` and `RelayMain.java:30`, and remove the unused webmvc and resource-server starters. Files: `services/analytics-feed/src/main/.../FeedMain.java`, `services/audit-relay/src/main/.../RelayMain.java`, both `pom.xml` and `Dockerfile` (the `-jar app.jar run` entry stays).
6. **pharmacy feed-relay as a Spring non-web profile** (S). Same pattern; it replaces the pre-Spring branch at `pharmacy/Platform.java:38` and the `DriverManager` at `FeedRelayMain.java:30`.
7. **nutrition-delivery as a Spring non-web app** (S-M). `events/nutrition/NutritionDeliveryMain.java` runs from the clinical-core image as a CronJob. Give it its own small Boot entry point with a Boot DataSource in place of `:52`.
8. **operations-core capture workers on DataSources** (S). Change `ChargeCaptureWorker.java:94` and `FolioCaptureWorker.java:85` to configured Hikari DataSources. The real fix is plan D3.3, which replaces these cross-database reads with billable-service events.
9. **Gate witness and cell-epoch worker** (S each). Either move them to Spring Boot (the gate witness as a small Boot app with an HTTPS connector) or record in the module document that they are field and edge tools outside the rule. The owner must decide whether a LAN gate device counts as a "backend process".
10. **clinical-core handlers to `@RestController`, one module per PR** (L, about 36 PRs). Re-enable `DispatcherServlet` and `WebMvcAutoConfiguration` and map controllers ahead of the `LegacyHandlerServlet` fallback. Order from the plan:
    1. triage and consultation (12 classes, contract and journey proof exist);
    2. the read-only lists: worklists, statistics, practitioners, note signatures;
    3. allergy, medication, dose administration and observation governance;
    4. laboratory, imaging and the viewer gate, nursing;
    5. ADT, beds, diagnoses, attachments and nurse assignments;
    6. registration, identity stubs, attributes, staff cell, workflow rules.

    Each slice proves byte-identical responses against recorded exchanges. At the end, delete `LegacyHandlerServlet`, `ServletHttpExchange`, `PrefixRouter`, `ProductionRouter` and `ClinicalHttpGateway`; the check is that `grep com.sun.net.httpserver` finds nothing.
11. **clinical-core onto Spring JDBC** (M). Keep `PooledDataSource` (Hikari) but expose it as the Boot DataSource bean. Move the JDBC helpers (`BedOccupancyJdbc.Refused` and others) to `JdbcClient` gradually; this can be done module by module together with step 10.
12. **clinical-core token checking to Spring Security resource server** (M, high risk, separate review). The pinned JWKS becomes a custom `JwtDecoder`, and the workforce-grant and patient-scope checks become authorization managers. The 401 and 403 bodies must not change.
13. **Demo and live OIDC issuer to Spring Boot** (S-M). Rewrite `deploy/synthetic/oidc-issuer/Issuer.java` (448 lines) as a Boot app. Because live depends on it and production has no issuer at all, decide first whether a Spring Authorization Server-based **staff issuer** (paired with staff-signin) becomes the production issuer. That is an owner decision, since "no Keycloak" leaves this gap open.
14. **identity-core: a new Spring Boot service for M33** (L). Write the OpenAPI contract first. Port `grant-admin-service.mjs` and `screens-service.mjs` (keeping the `services/identity/db` SQL functions and their maker-checker rules), then turn the two web `route.ts` files into proxies and remove their `pg.Pool`.
15. **Grant sync worker to Spring** (S-M). Rewrite `services/identity/sync/workforce_grant_sync_main.mjs` and `workforce_grant_feed_sync.mjs` as a non-web Boot worker in identity-core, and move the Helm `grant-sync.yaml` to the identity-core image.
16. **Session, replay and audit SQL out of the web app** (M). The OIDC replay store, staff session store, security audit and janitor (`lib/oidc-replay-postgres.mjs`, `postgres-staff-session-store.mjs`, `identity-security-audit.mjs`, `expired-staff-session-janitor.mjs` and the attestation modules) move behind identity-core APIs. The cookie stays in the BFF (D2). Then remove `pg` from `apps/web/package.json`.
17. **Business rules out of the BFF** (S-M):
    - NEWS2 for triage becomes a server-computed field on the triage read, so `triage-news.mjs` only displays it;
    - the role capability ceiling and the triage capability map are served by the backend rather than copied.
18. **Delete `apps/web/lib/synthetic-preview`** (S, owner decision D5) once the demo runs fully on the real services.
19. **SEDM in Go** (`tools/deployment-manager`, about 5.2k lines) (L if rewritten). It is an installer and recovery tool with its own HTTP API. Record an explicit owner decision on whether it is in scope for "every backend process on Spring Boot"; AGENTS.md §2 forbids a *new* backend in another language, and this one already exists.

---

## Not verified

- Nothing was built, run or deployed. The counts come from grep and can include comments; for example, the controller counts are files that contain the annotation.
- I did not check the runtime configuration of demo and live (which environment variables are actually set). The claims about the 3 role pools rest on the Helm template, and the claim that demo and live do not set them rests on the compose overlays.
- The janitor having no caller is based on `git grep` over `apps/web` only. It could be started from a script outside it.
- I did not check route by route whether each of the 102 web routes is a pure proxy. A spot check shows thin delegates into `lib/*` BFF modules that use allow-lists.
- Per-handler operation counts for clinical-core were not tallied; the counts above are handler classes and router entries.
