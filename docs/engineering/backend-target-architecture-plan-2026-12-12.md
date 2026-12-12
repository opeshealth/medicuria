# Backend target architecture: audit and plan

12 December 2026. Written after a read-only audit of the whole repository at `main` `11336f0dc`, plus PR 631 (staff sign-in on Spring Boot). This is an engineering plan. It approves nothing clinically, legally or for production, and Issue #71 stays open.

**Goal (owner, 12 December):** the whole backend on Java Spring Boot and PostgreSQL, API first and run as a product, with OpenAPI contracts. Event-driven design, domain-driven design and CQRS are used **where they solve a real problem**, not everywhere.

**Rules this plan keeps** (from `docs/WHAT-WE-ARE-BUILDING.md` and the architecture v2.1):
- Every migration works in stages and keeps the clinical rules, API behaviour, database schema, row-level security, transactions, audit and outbox.
- The same behaviour is proven before each switch.
- No Kafka and no service splits without a real need.
- The web stays Next.js.
- Current staff ID + PIN sign-in stays, and there is no Keycloak.

---

## 1. Where we are

### 1.1 Runtimes

| What | State | Proof |
|---|---|---|
| PostgreSQL | Every service. One database per service, plain SQL migrations (`V###`/`R###`), restricted runtime roles, row-level security | `deploy/synthetic/init/db-init.sh`, `deploy/production/images/migrator/migrate.sh` |
| 20 Spring services | Native Spring MVC (`@RestController`), Spring Security OAuth2 resource server, Spring JDBC on HikariCP, Spring Boot 4.1.2, Java 25 | analytics, audit, cell-lifecycle, clinical-content, hr-payroll, insurance, integration-management, nutrition, offline-sync, operations, pharmacy, portal, privacy, programmes, referrals, reliability, scheduling, specialty |
| **clinical-core** (37k lines, the largest) | Spring Boot runs the web server only. Its 36 endpoint handlers are still written for the old JDK `HttpHandler` interface and run through an adapter (`LegacyHandlerServlet`). It has its own token checking and plain JDBC. The JDK server itself was removed on 12 December | `org.medicuria.boot.*`, `ProductionCompositionRoot` |
| **staff-signin** | On Spring Boot in PR 631 (Spring MVC controller). No Spring Security; plain JDBC without a pool. Missing from the production Helm chart and image list | `services/staff-signin` |
| analytics-feed, audit-relay (workers) | Plain Java `main`, no Spring context, although their builds pull in Spring | `FeedMain`, `RelayMain` |
| Synthetic OIDC issuer (demo only) | One Java file on the JDK HTTPS server | `deploy/synthetic/oidc-issuer/Issuer.java` |
| **Identity backend (M33) and staff login** | **Not Java.** Lives in the Next.js app: OIDC login, session store, replay store, security audit, and the M33 admin and screens APIs read and write PostgreSQL directly with `pg`. A Node worker copies workforce grants between databases | `apps/web/lib/identity-*`, `apps/web/app/api/identity-and-access/*`, `services/identity/sync/*.mjs` |
| Rest of the web app | Proxy and backend-for-frontend (BFF) routes with allow-lists; no database access | 101 `route.ts`, 28 `proxy-policy` files |

**Conclusion.** The backend is about 85% Java Spring Boot by service count. The real remaining work is:
1. clinical-core's handlers;
2. the identity backend that lives in Next.js and Node;
3. three small Java programs not yet on Spring (two workers, the demo issuer).

### 1.2 APIs and contracts
- 63 OpenAPI 3.1 files, 1,298 operations. About **85% of implemented routes** have a contract.
- **No contract:**
  - portal-core (52 routes, patient-facing)
  - specialty-core (21)
  - operations M36 devices (30), M15 blood (17) and most of M14
  - referrals evidence (9)
  - about 25 clinical-core routes (queue calls, arrivals, nurse assignments, staff cell)
  - M33 identity
- **Contract quality:**
  - 44% of operations have no response schema; billing, laboratory, imaging, nursing, insurance and stores are route lists only.
  - Eight contracts are **generated from Java code**, which is code first, not API first.
- **Checking:**
  - About 50 static tests compare contracts with source code.
  - Only **one** workflow (triage → consultation) is checked against a running service.
  - There is no linter and no breaking-change check.
- **No common conventions:**
  - Errors come in 4 shapes in contracts and 2 at runtime, none is the standard `application/problem+json`, and there are no correlation IDs.
  - Retries use either the `Idempotency-Key` header or `commandId` in the body.
  - Pagination is mixed.
  - Security schemes have 11 different names.
- **Product layer:** no version/deprecation policy, no API catalogue, no sandbox credentials, no SDK, no gateway quotas and no FHIR server. Architecture v2.1 §9 asks for all of these.

### 1.3 Events
- **Outboxes:** about 25, every one written in the same transaction as the change. This part is done well.
- **No broker.** Architecture v2.1 §5 names Kafka and Debezium, but neither exists. Delivery uses about seven hand-built relays, each with its own lease, retry and dead-letter code.
- **`clinical_outbox` cannot fan out:**
  - It has one `delivered_at` per row, so one consumer per event type.
  - Billing and pharmacy work around this by reading clinical tables in another database.
- **Most events have no consumer**, including safety escalations:
  - blood transfusion reaction
  - bedside blood mismatch
  - `imaging.critical_finding`
  - `nursing_task.escalation_required`
- **Polling instead of events:**
  - Payment clearance is re-checked every 5 s, plus one HTTP call per patient on each triage-queue read.
  - Seven copies of the facility time-zone reader poll scheduling-core.
  - Several services poll the HR roster.
- **Gaps in the event contracts:**
  - There is one draft envelope schema, no event catalogue and no AsyncAPI.
  - Naming is inconsistent.
  - There is a naming bug: clinical-content-core emits `m26.*`, which is nutrition's prefix.
  - No outbox is ever cleaned up.

### 1.4 Domains and CQRS
- **Working parts already in place:**
  - Real aggregates with idempotent commands (triage case, encounter core, ledger).
  - Audit and outbox written in the same transaction.
  - Identifier-only worklist indexes.
  - One true event-fed projection (bed state).
- **Weaknesses:**
  - clinical-core has package cycles (`longitudinal` ↔ `observation` ↔ `registration`).
  - Shared plumbing is hidden inside module classes (`BedOccupancyJdbc.Refused` is used 120 times).
  - Patient merge hard-codes about 40 tables from other modules.
  - There are no dependency rules in CI.
- **Billing reads about 14 clinical tables** directly from another database (`db/source-authority/clinical__m19_*.sql`), which breaks the "storage is private" rule (architecture §4).
- **Platform classes are copied, not shared:** cell placement in 18 services, each copy different; facility settings and zone in 6–7.
- **Expensive reads on write tables:**
  - The triage facility queue: per patient, a consent call, a decrypt and a billing call.
  - Live statistics: up-to-366-day aggregates over transactional tables.

---

## 2. Target

| Area | Target |
|---|---|
| Runtime | Every backend process is a Spring Boot application, web services and workers alike. HTTP goes through Spring MVC controllers; tokens are checked by Spring Security; databases are reached through Spring JDBC on HikariCP. PostgreSQL stays the only store |
| Web app | Next.js is a pure BFF: pages, sessions and proxies. No business rules and no SQL. The staff login and session cookie may stay in the BFF (decision D2) |
| API first | The contract is written or changed first, reviewed, then implemented. CI fails when code and contract differ, and when a change breaks existing clients without a new version |
| API as a product | One documented convention set, a published catalogue, a version and deprecation policy, a sandbox, partner credentials through M35, quotas, generated clients, and a FHIR R4 facade for interoperability |
| Events | Used where a fact in one service must change another service, or where polling wastes resources or delays safety information. A shared outbox relay with per-consumer delivery, a catalogue with JSON schemas and AsyncAPI, retention, and inbox dedup at every consumer. PostgreSQL-based delivery until a measured need for a broker (decision D1) |
| DDD | clinical-core stays **one deployable, a modular monolith** with enforced module boundaries (architecture §1). Patient identity is a published contract. Billing receives billable-service events instead of reading clinical tables. Platform code lives in one shared library |
| CQRS | Only where reads hurt: the triage queue, payment clearance display and statistics. Everywhere else, commands and queries share tables, as today |

**What we will not do** (over-engineering here):
- event sourcing;
- a command bus;
- splitting clinical-core into microservices;
- CQRS for the administrative modules, settings or small single-module services;
- separate read databases for the doctor's queue or ward board.

---

## 3. The plan

Each slice follows the same steps, then ships on its own:
1. contract first;
2. a failing test;
3. the change;
4. a parity proof (same answers before and after);
5. merge;
6. deploy to the demo and live.

Sizes: S = a day or two, M = about a week, L = several weeks. Order matters inside each phase; phases B–F can overlap once A is done.

### Phase A: guardrails (S–M, first)
1. **ADRs** in `docs/architecture/decisions/`:
   - API conventions: errors, retries, pagination, versioning, deprecation.
   - Event delivery and catalogue.
   - clinical-core module boundaries.
   - Where the identity backend lives.
   - Each records the owner's decision on D1–D5 below.
2. **Error model:** RFC 9457 `application/problem+json` with `type`, `title`, `status`, `code` and `correlationId`. The rollout adds fields: the existing `code` / `error` fields stay, so no client breaks. One shared helper per stack.
3. **Contract checks in CI on every PR:**
   - an OpenAPI linter with house rules;
   - a breaking-change diff against `main`;
   - the existing static parity tests moved off path filters, so every controller change is checked.
   - New tools need approval (D3).
4. **Dependency rules for clinical-core:** the module packages may not form cycles, and modules use only an explicit `kernel` package. These start as reporting checks, then become blocking.

### Phase B: Spring Boot everywhere (L)
1. **staff-signin:** merge PR 631. Then:
   - add a HikariCP pool;
   - add Spring Security for the headers and the redeem secret check, with the same answers;
   - add it to the production Helm chart and image list.

   (S)
2. **Workers** (analytics-feed, audit-relay): run as Spring Boot non-web applications (`CommandLineRunner`, HikariCP), or remove the unused Spring starters if the owner prefers them as plain tools. (S)
3. **clinical-core handlers → Spring MVC controllers**, one module at a time. Each slice:
   - keeps the route, request and response byte-for-byte;
   - is proven by recorded exchanges validated against the contract, plus the existing integration tests.

   Order:
   1. Triage and consultation, because the full contract and journey proof exist.
   2. Read-only handlers (worklists, statistics, practitioners).
   3. Observations, allergies, medication, dose administration.
   4. Laboratory, imaging, nursing.
   5. ADT and beds.
   6. Registration.

   The adapter and the hand-written router go when the last handler moves. (L)
4. **clinical-core token checking → Spring Security resource server**, after B3. It keeps:
   - the pinned JWKS;
   - the workforce-grant check;
   - the patient-scope rules;
   - the same 401/403 answers.

   High risk: reviewed separately and proven with the existing security tests. (M)
5. **Identity backend (M33) → a Java `identity-core` service:**
   1. The admin and screens APIs (grant-admin, accounts, privileges, sessions, break-glass), keeping the existing SQL functions and their maker-checker rules.
   2. The Node grant-sync worker becomes a Spring worker.
   3. The web routes become proxies.

   The staff login and session cookie stay in the BFF unless the owner decides otherwise (D2). (L)
6. **Demo OIDC issuer:** move to Spring Boot for consistency. Demo only, so last. (S)
7. **Clean-up:**
   - delete clinical-core's dead `scheduling` copy (scheduling-core is the live one);
   - delete the never-started dispatchers;
   - fix stale comments.

   Deleting the 8k-line demo fake backend in `apps/web/lib/synthetic-preview` needs D5. (S)

### Phase C: API first, API as a product (L, in parallel with B)
1. **Close the contract gaps:** portal-core, specialty-core, M36, M15, M14, referrals evidence, clinical-core's missing routes, and the new identity-core. (M)
2. **Complete the response schemas** for the route-list contracts: billing, laboratory, imaging, nursing, insurance, stores, transport. Add examples. (M)
3. **Stop generating contracts from code.** The contract becomes the source; the generators become checks that the code matches. (S)
4. **Check contracts against running services** for each workflow, extending the triage recorded-exchange check to every workflow journey as it is built. (M, ongoing)
5. **Conventions:**
   - `Idempotency-Key` accepted everywhere; clinical-core's `commandId` stays and maps to it.
   - Cursor pagination for new lists.
   - `ETag` / `If-Match` where records carry a version.
   - One security-scheme name.
   - All existing behaviour stays, with additions only. (M)
6. **Product layer:**
   - an API catalogue rendered from the contracts (the generator for the triage reference exists);
   - the version and deprecation policy;
   - sandbox credentials and partner keys issued and enforced through M35;
   - quotas at the edge;
   - generated clients for the web app and phone apps once contracts are complete.

   (L)
7. **FHIR R4 facade with a CapabilityStatement**, a separate track for interoperability (Patient, Encounter, Observation, MedicationRequest, DiagnosticReport first). (L)

### Phase D: events where they are needed (M–L)
1. **Shared relay library:**
   - one implementation of lease, fence, retry, dead-letter and metrics, replacing about seven copies;
   - per-consumer delivery rows for `clinical_outbox` (as billing's `m19_relay_deliveries` already does), so one event can have several consumers;
   - outbox retention.

   (M)
2. **Event catalogue:**
   - naming convention;
   - JSON schemas per event and AsyncAPI documents;
   - fix the `m26.*` bug.

   (M)
3. **The flows, in priority order:**
   1. **Undelivered safety escalations → notifications (M37):**
      - blood reaction;
      - bedside mismatch;
      - imaging critical finding;
      - nursing escalation.

      Also start `LabProgrammeRelay` in the production start-up (found not started).
   2. **Payment clearance:** billing's `m19.clearance.changed` feeds a clearance record in clinical-core. This removes the 5-second re-check loop and the per-patient billing calls on queue reads. The call gate keeps its live check unless the clinical owner accepts the record's freshness.
   3. **Billable services → billing.** Clinical and pharmacy events replace billing's direct reads of their tables. Afterwards, the cross-database grants are removed.
   4. **Facility settings changed** (scheduling) replaces the seven polling copies of the time-zone reader.
   5. **HR roster published** replaces the roster polling.
   6. **One "notification requested" contract** replaces each producer's own HTTP client.
   7. **Staff sign-in audit** forwarded to the audit service (it is not today).
4. **Stays synchronous:**
   - consent decisions;
   - clinical content lookups;
   - existence checks;
   - bedside device verification.

   These are point-in-time decisions where an old copy could be unsafe.

### Phase E: domain boundaries and read models where they help (M–L)
1. **clinical-core kernel package:** move the shared refusal, connection, transaction and JSON helpers out of module classes. Break the three package cycles. Split `facility` into ADT and beds, diagnoses, and practitioners. (M)
2. **Patient merge:** each module registers what it holds for a patient, instead of the merge code knowing 40 tables. (M)
3. **Shared platform library** for cell placement, facility settings and zone, ending 18 drifting copies. (M)
4. **Triage queue read model**, written in the same transaction, with non-clinical fields only (stage, station, assignee, priority code, arrival time, payment state). Add a batched consent check. This removes the per-patient decrypt and HTTP calls on every queue read. (M)
5. **Statistics off the transactional tables:** feed clinical events into analytics-core's existing facts store, or use summary tables (architecture §10 and §21). (M)
6. **Encounter aggregate boundary** (encounter, notes and observations share one revision): measure conflicts first; change only if the numbers show a problem. (S to measure)

### Phase F: every hospital configured at installation (M, owner decision 12 December)

Medicuria is installed in many hospitals, each with its own configuration. No workflow is forced by code: every blocker, two-person check, approval and hospital value is a setting with an industry-standard default. It is chosen at installation and changed later by administrators on the settings dashboard.

**What exists:**
- The installer (`apps/deployment-manager`, wizard step `hospital`) records the hospital name, country, time zone and languages.
- `registers/facility-settings.json` lists 63 settings, each with an owner service, read and write API, permission and default. They are built from `registers/facility-settings.d/*.json`.
- `tools/check_hardcoded_settings.py` catches values written in code.

**What is missing:**
- The installer cannot set any of the 63 settings, or the checks and blockers being made configurable, for a particular hospital.
- One hospital's configuration cannot be copied to another.

**Work:**
1. **One settings catalogue.** Every new check or blocker is registered in `registers/facility-settings.d/` in the same change that adds it (the configurable workflow rules work does this first). A CI check fails when code reads a setting the catalogue does not list.
2. **Installation profile.** Add an installer step that shows the catalogue grouped by area (triage, orders, pharmacy, billing, staff, prints), with the defaults pre-filled. The administrator's choices are saved in the installation plan.
3. **Applied through the services' own APIs.** On first start, the installer writes each chosen value through the owner service's write API as a recorded, audited settings change. Nothing is written directly to databases, so installation goes through the same permission, versioning and audit rules as later changes.
4. **Export and import.** A hospital's settings can be exported to a file and imported into another installation. Import reviews each difference before applying it, so a second hospital starts from the first one's configuration.
5. **Ready-made starting profiles:**
   - shortest real path, the default;
   - teaching hospital with extra checks;
   - small clinic.

   They are plain files in the repository that an administrator can pick and then adjust.

**Limits:**
- Security controls (role-based access, tenant isolation, audit, sign-in) and the Issue #71 release gates are not hospital settings.
- Turning a safety check off is allowed: it is an administrator's decision, recorded in the audit log.

---

## 4. Decisions the owner needs to make

| # | Question | Recommendation |
|---|---|---|
| D1 | Message broker: Kafka + Debezium now, as architecture v2.1 §5 says, or PostgreSQL-based delivery until a measured need, as `WHAT-WE-ARE-BUILDING.md` says? | **PostgreSQL delivery now** with the shared relay (D-phase). It works offline on one hospital server, with no extra system to run. Revisit when volume or the number of consumers needs it, and record this in an ADR so the two documents agree |
| D2 | Where does staff login live? | **Login and session cookie stay in the Next.js BFF** (a standard BFF pattern, already working). **Identity administration (M33) moves to a Java service**, so no business rules or SQL remain in the web app |
| D3 | New development tools: generating and serving OpenAPI from Spring (springdoc), an OpenAPI linter and a breaking-change diff, and dependency tests (ArchUnit) | Approve all four. They are build and test tools only, nothing ships to the hospital, and they replace about 50 regex-based checks |
| D4 | Error format change to `application/problem+json` | Approve, rolled out by adding fields (old fields stay), so no client breaks |
| D5 | Delete the demo-only fake backend in the web app (8k lines that copy service behaviour) | Delete once the demo runs fully on the real services; it drifts from them and hides gaps |

---

## 5. What is in flight

- **PR 631:** staff sign-in on Spring Boot, with its first CI lane for the sign-in database tests.
- **Unpushed branch `claude/configurable-workflow-rules`:** every two-person check and blocker as an admin setting. It builds on PR #630's second-clinician setting and renumbers to V504.
- **`docs/engineering/clinical-core-spring-boot-migration.md`:** remains the detailed guide for phase B3 and B4.
