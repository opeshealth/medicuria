# clinical-core: staged move to Spring Boot

> **Older document.** Parts of it are wrong now. For how clinical-core runs on Spring Boot today, read [ADR-clinical-core-spring-mvc-2026-12-19.md](../architecture/decisions/ADR-clinical-core-spring-mvc-2026-12-19.md).

Status: plan only; nothing was built or run. Baseline `main` 9b9c04956 (plus docs commit a98af71f3). Written 2026-12-12.

**For the owner.** clinical-core (registration, triage, consultation, wards and the gated clinical modules) is the one large Java service that does not run on Spring Boot. It uses Spring Boot's version list only; it runs on the small web server built into Java, wired by hand. This plan first swaps the web server and start-up underneath the existing code, which stays untouched. A test suite that talks to both versions proves that callers see no change, starting with triage → doctor's queue → consultation. Only then is the demo switched, with a one-setting way back. Handlers are restyled for Spring afterwards, one package at a time. No database change, no new infrastructure, no rewrite.

Short names: `cc/` = `services/clinical-core/src/main/java/org/medicuria/`; `PCR` = `cc/production/ProductionCompositionRoot.java`; `STR` = `cc/testdeployment/SyntheticTestCompositionRoot.java`; `ccs/` = `services/clinical-core/`; `ops/` = `services/operations-core/`; `syn/` = `deploy/synthetic/`.

## 1. Where we are

| Topic | Today | Evidence |
|---|---|---|
| Spring at run time | None. The parent only pins versions | `ccs/pom.xml:5-7`, `:16-19` |
| Entry points | Two `main` methods. The demo and live compose stack start the test-stack ("synthetic") one; the chart uses the production one | `STR:365-374`, `ccs/Dockerfile:15`, `syn/compose.yaml:138-141`; `PCR:513-521`, `ccs/Dockerfile.production:16` |
| Web server | JDK `HttpServer`, plain HTTP, 32 fixed threads | `PCR:480-482`; `STR:288-292`, `:306-308` |
| TLS | None in process; wildcard bind refused; TLS ends at the edge | `PCR:58`; `cc/production/ProductionConfig.java:66-67` |
| Handlers | `HttpHandler.handle(HttpExchange)`: 38 classes, 12 in triage | counts below |
| Routing | Production: one exact router, 36 routes, JSON 404 otherwise; start-up refuses if two routes claim one of 65 probe paths. Synthetic: 16 prefix contexts with if/else chains | `PCR:345-382`, `:407-472`; `cc/production/ProductionRouter.java:21-37`; `STR:103-238`, `:307` |
| Sign-in check | No filter. Each handler calls `BearerAdmission` after its own path and envelope checks | `cc/http/BearerAdmission.java:13-21`; `cc/triage/TriageCommandHttpHandler.java:78-81` |
| Limits, JSON | Per handler: method, forbidden headers, content type, length; strict parser rejecting duplicate keys | `TriageCommandHttpHandler.java:40-54`, `:82-85`; `cc/triage/TriageStrictJson.java:82` |
| Responses | One class writes every response: seven security headers, a server-made `X-Request-ID`, fixed length | `cc/http/ClinicalResponse.java:10-24` |
| Pools | Hikari, 16 by default, one pool per database role | `cc/persistence/PooledDataSource.java:20-35`; `PCR:244`, `:385`, `:502-510` |
| Transactions, row-level security | Manual. `app.tenant_id`, `app.facility_id`, `app.actor_id` last one transaction; each JDBC class commits itself | `cc/facility/ScopedDbTransaction.java:7-12`; `PCR:191-195`; `cc/triage/TriageJdbcPersistence.java:17-26` |
| Audit, outbox | Written in the same transaction as the change; relays are background threads | `TriageJdbcPersistence.java:237-247`; `PCR:384-398`, `:489-493` |
| Start-up | Every trust input is checked before the port opens; refusal exits 78 | `PCR:142-186`, `:513-518` |
| Issue #71 gates | Read the process environment on every call; answer 503 before authentication | `cc/safety/ModuleGate.java:23-30`; `PCR:294` |

```
cd services/clinical-core; M=src/main/java
grep -rl "implements HttpHandler" $M | wc -l             # 38
grep -c "^    route(" $M/org/medicuria/production/ProductionCompositionRoot.java    # 36
grep -o 'routes.put(' $M/org/medicuria/testdeployment/SyntheticTestCompositionRoot.java | wc -l    # 16
grep -rho "\.commit()" $M | wc -l                        # 52;  @Transactional: 0
grep -rho "HttpServer.create" src/it src/test | wc -l    # 47, in 44 files
grep -l clinical-core ../../.github/workflows/* | wc -l  # 21, of which 12 run Maven
```

**Differences between the two start-up classes that affect the migration**

| # | Production | Synthetic (what the demo runs) |
|---|---|---|
| 1 | Exact router, JSON 404 (`ProductionRouter.java:33-37`) | 16 JDK prefix contexts (`STR:307`); other paths get the JDK's own non-JSON 404 (JDK behaviour; no test here covers it) |
| 2 | Pinned-key verifier, database roster (`PCR:183-188`) | Test verifier, file roster (`STR:91-93`) |
| 3 | `/health/live`, `/health/ready` (`PCR:334-346`) | Only `/api/v1/clinical/synthetic/mode` (`STR:397-400`), used by the image health check (`ccs/Dockerfile:14`) |
| 4 | No extra headers | Two extra headers on every response (`STR:283-285`) |
| 5 | No cache | Five-second patient directory cache per process (`STR:270-273`, `:319-346`) |
| 6 | Workers start inside `assemble()` and `start()`, no stop hook (`PCR:309`, `:330`, `:388`, `:392`, `:489-493`) | Same pattern (`STR:157`, `:247`, `:257`, `:309-311`) |
| 7 | Outbox and indexer connections pooled (`PCR:244`, `:385`) | Raw `DriverManager` (`STR:245`, `:352`) |
| 8 | Full wiring | No imaging viewer gate or identity stubs; governance services null (`STR:237`); placement guard without patient gate (`STR:222` vs `PCR:221`) |
| 9 | Default build; image copies all runtime jars (`ccs/Dockerfile.production:8`) | Needs profile `synthetic-test-deployment` (`ccs/pom.xml:13`, `:21`); image copies three named jars (`ccs/Dockerfile:6`) |
| 10 | Memory set by the chart | `-Xmx96m` (`syn/init/secrets.sh:155`); Spring services get `-Xmx128m` (`secrets.sh:19`) |

## 2. Target

"Runs on Spring Boot" is true when all of these can be checked:

1. The process main class carries `@SpringBootApplication` and calls `SpringApplication.run`, as `ops/src/main/java/org/medicuria/operations/OperationsApplication.java:7-9`.
2. Requests are served by the embedded server from `spring-boot-starter-webmvc` (`ops/pom.xml:10`); `grep -r "HttpServer.create" ccs/src/main` finds nothing.
3. Token verification runs in a Spring Security filter chain that wraps the existing verifier (pinned keys, login age, roster, session epoch) rather than the standard resource server of `ops/.../OperationsSecurity.java:31-47` (Q2).
4. Pools are Spring beans, closed on shutdown. New code follows the house pattern, `TransactionTemplate` with transaction-local `set_config` (`ops/.../OperationsStore.java:28-47`).
5. `/health/live` and `/health/ready` keep answering; the chart probes them (`deploy/production/chart/medicuria/templates/clinical-core.yaml:311-319`). Actuator is Q3: today "No service ships actuator" (`ops/Dockerfile:14`).
6. Port, address, threads and header size live in `application.yml`, bound to the existing `MEDICURIA_*` names (`ops/src/main/resources/application.yml:2-7`).
7. Handlers are `@RestController` classes (operations-core has 43 such files).

**Stays as it is:** domain services; the hand-written JDBC (96 files call `prepareStatement`); all SQL and migrations; the strict JSON parsers; `ClinicalResponse` bodies and headers; `ModuleGate`; `ProductionConfig` refusal codes; the `app.*` row-security variable names (operations-core uses `medicuria.*`, `OperationsStore.java:46-47`; do not "align" them).

## 2b. Where it stands (2026-12-12)

- **Stage 3 done.** The signed-in triage to consultation journey passed on Spring Boot (CI run 48944143785: 15 of 15 steps, 159 recorded exchanges checked against the contract), next to the same journey on the JDK server. The demo and live clinical services were then switched to Spring Boot by the deployment setting, after a database backup each.
- **Stage 6a done, on the owner's instruction ("once you switch delete the other backend").** The JDK HTTP server is no longer started anywhere: both start-up classes open the port through `ClinicalCoreApplication.serve`, `MEDICURIA_CLINICAL_RUNTIME` accepts only unset or `spring` (`jdk` refuses to start), and the JDK-against-Spring comparison test (`RuntimeParityIT`) was removed with it. Every test that hosts a handler uses the Spring Boot host. The quick way back (set the value back) no longer exists; going back means the previous image.
- **Not yet done.** Stage 4 (handlers become Spring controllers) and stage 6b. The handlers still implement the JDK's `HttpHandler` interface and are served by Tomcat through `LegacyHandlerServlet`; `com.sun.net.httpserver` imports remain in the handler classes until stage 4 converts them.

## 3. Stages

**Adapter first, not a rewrite.** The handlers use only four request calls (`getRequestHeaders` 45×, `getRequestURI` 43×, `getRequestMethod` 43×, `getRequestBody` 28×) and write every response through one class (`ClinicalResponse.java:23`); three places add a response header first (`cc/imaging/ImagingViewerGate.java:165`, `cc/statistics/StatisticsHttpHandler.java:105`, `STR:284`). `HttpExchange` is an abstract class and `Headers` a public one, so a servlet-backed subclass of seven methods hosts every handler unchanged. A rewrite first would re-create 37 hand-ordered check sequences (404, then 405/400/415/406/413, then 401, then 422/409/412, then 503: `TriageCommandHttpHandler.java:78-101`) before any proof exists.

| Stage | What changes | Files | Behaviour kept by | Proof | Roll back |
|---|---|---|---|---|---|
| **0 Parity harness** | Test helper `ClinicalTestServer` (hosts a handler on either runtime, chosen by `-Dmedicuria.test.runtime`); raw-socket corpus and journey transcript for triage and consultation. Repair the two CI lanes that already fail (R9) | About 6 new files in `ccs/src/it/java/org/medicuria/parity/`; `tools/check_java_security.sh:5`; `tools/check_longitudinal.sh:12`; move one JUnit test out of `ccs/src/test` | No `src/main` change | Suite and both lanes green on the JDK runtime | Revert |
| **1 Spring host** | (a) Still on the JDK runtime, the synthetic class registers one `/` handler, `PrefixRouter`, reproducing longest-prefix dispatch. (b) Each `start()` splits into "assemble and start workers" and "bind". (c) Add `spring-boot-starter-webmvc`; new package `org.medicuria.boot`: `ServletHttpExchange`, `LegacyHandlerServlet` (mapped `/*`, ahead of Spring MVC), `ClinicalCoreApplication`; `SyntheticClinicalCoreApplication` in the test-only package; `application.yml` pinning 32 threads, accept queue 128, header size. Assembly and exit 78 come before `SpringApplication.run`. No security or JDBC starter yet | `ccs/pom.xml`; `PCR:477-521`; `STR:283-314`, `:365-374`; `ccs/Dockerfile:6`; 5 new classes, one yml; `tools/certification/sbom.py:8` | Handlers, router and `assemble()` bodies untouched; JDK stays the default | Stage 0 suite green on both runtimes; `ProductionStartupRefusalTest` plus a new "port not open after refusal" test | Setting stays `jdk`; revert |
| **2 Side by side** | Test stack only: a second container of the same image on the Spring runtime, same database, pool of 4, no outbox or sweep settings so no duplicate workers (`STR:153-158`, `:242-264`), unreachable by the web app. Run the suite against both; record memory and start time | New `syn/compose.parity.yaml`; one CI job | Serving container untouched | No blocking difference (§4) on three consecutive runs | Remove the overlay |
| **3 Switch** | Image entry point picks the main class from `MEDICURIA_CLINICAL_RUNTIME` (`jdk` or `spring`). Switch the CI stack, then the demo, then live on the owner's word | `ccs/Dockerfile:14-15`; `ccs/Dockerfile.production:16`; `syn/init/secrets.sh:155`; `syn/compose.yaml:149-165`; chart template | One image holds both runtimes | All stack lanes plus the parity suite on the switched stack | Set the value back, recreate the container; no rebuild |
| **4 Controllers** | First a security chain that runs the existing admission once per request and never rejects or adds headers. Then, per package, a controller takes the raw request, calls the same parser, gateway and JDBC, and answers as `ClinicalResponse` does; Spring's own 404/405 map to the existing JSON. The router stays the front door and forwards converted routes. Order: statistics (1 handler, pilot), facility (6), registration (3), longitudinal (4), observation (1), triage (12), then gated modules (7; Q4) | One package per pull request | No Jackson binding, bean validation or `@Transactional` | That package's corpus identical before and after; its existing tests | Route flag back to the old handler |
| **5 Spring-managed plumbing** | Pools become named beans (four roles, so no auto-configuration); workers and the key refresh get start and stop; server settings move to yml; `ProductionConfig` remains the validator. Per-transaction code does not move | `PCR`, `STR`, one new configuration class | Same pool sizes and timeouts (`PooledDataSource.java:25-34`); same start order | Refusal tests; `deploy/production/tests/connection_budget.py:42` | Revert |
| **6 Retire** | (a) After stage 3 has soaked: delete the JDK bind and the runtime setting. (b) After the last controller: delete adapter, router and `com.sun.net.httpserver` imports; move the remaining tests to the helper | `PCR`, `STR`, Dockerfiles, `org.medicuria.boot` | — | `grep -r com.sun.net.httpserver ccs/src/main` empty; all lanes | 6a ends the quick way back: owner's go needed |
| **7 staff-signin** | Now, independently: compile for Java 25; versions and enforcer rule from the Boot parent (`services/staff-signin/pom.xml:8`; no parent today). Not yet a Spring host: it is every user's front door, keeps sign-in flows and codes in memory (`.../signin/SignInServer.java:68-69`), limits by remote address (`SignInServer.java:288`; clinical-core handlers never read it) and has 96 MB (`services/staff-signin/Dockerfile:18`). Host it after stage 3 proves the adapter; `SignInHttpPgTest` is its parity suite | `services/staff-signin/pom.xml` | No runtime change | Its 9 test classes | Revert |

## 4. Parity proof

The comparison is differential: the same requests go to both runtimes at the same commit, so workflow fixes never invalidate it.

| Compared | Rule | Masked |
|---|---|---|
| Status code | Exact | — |
| Body | Exact bytes | Server-made ids, times, digests |
| Headers | The eight of `ClinicalResponse.java:13-21`, `Content-Length`, the two synthetic headers, `Allow`, `Set-Cookie`, `Location` | `X-Request-ID` value, `Date`, connection headers |
| Database effect | Per command: rows added to the event, outbox and receipt tables (`TriageJdbcPersistence.java:237-247`) | Ids, times |

**Requests**

1. *Journey (existing tests, run on both).* Arrival, emergency intake, triage commands, signed triage, consultation queue, call, patient summary. In `ccs/src/it/java/org/medicuria/triage/`: `TriageSyntheticFlowPgIntegrationTest` (drives `tests/m03_triage_bff_pg.mjs`), `EmergencyIntakeHttpPgIntegrationTest`, `ConsultationEncounterTriagePgIntegrationTest`, `ConsultationMissedCallPgIntegrationTest`, `ConsultationQueueOrderingPgIntegrationTest`, `TriagePgIntegrationTest`. In `ccs/src/test/java/org/medicuria/triage/`: `TriageV56CommandHttpBatchesTest` (49 batches), `TriageHttpBoundaryBatchesTest`, `TriageReadHttpIntegrationTest`, `TriageV56WorklistHttpTest`. Whole process: `SyntheticTestDeploymentPgIntegrationTest`, `ProductionCompositionRootPgIntegrationTest`, `ProductionStartupRefusalTest`.
2. *Raw corpus (new; no raw-socket test exists today).* Per triage and consultation route: unknown path; unexpected query; wrong method including HEAD, OPTIONS, TRACE; each forbidden header (`Origin`, `Cookie`, `Expect`, `Transfer-Encoding`, `X-Tenant-Id` and the rest); duplicated `Authorization`, `Accept`, `Content-Type`, `Content-Length`; missing, zero, non-numeric and oversized `Content-Length`; body shorter or longer than declared; body one byte over the route's limit (1,024 to 16,384); bearer of 15, 16, 8,192 and 8,193 characters; duplicate key, unknown key, trailing bytes, invalid UTF-8; no token, expired token; a gated route with its gate closed (503 before 401).
3. *Concurrency and time.* 64 parallel facility-queue reads; 64 copies of one command with one `commandId` (one write, the rest `replay`, `TriageCommandHttpHandler.java:96`); a client that stalls after the headers; connection reuse; a request during shutdown. Outcomes must match; the pool must never time out (`PooledDataSource.java:29`); answers must arrive inside the web app's 7 to 25 second wait (`apps/web/lib/clinical-cell.mjs:41`).

**Measured on Java 25, 12 December 2026** (`RuntimeParityIT`, `maven:3.9-eclipse-temurin-25`, synthetic profile). 129 requests sent to both runtimes. 111 were answered by a handler on both and are identical in status, body and compared headers. 18 were answered by a web server before any handler on at least one runtime. For 16 of those both runtimes refuse. For 2 (`no Host header`, `Host twice`) only Spring's server refuses, with 400 as HTTP/1.1 requires (RFC 9112, section 3.2); the JDK server on Java 25 passes them to the handler, which treats them as any other request. The same test on Java 21 did not show this. These two are named in the test one by one; any other request that only one runtime refuses fails it. One limit differs: request headers above 16 KB are refused by Tomcat and accepted up to 380 KB by the JDK server. No blocking difference. The start-up refusal tests pass on both runtimes (34 tests in the run). Journeys on PostgreSQL 18.6 as the restricted role, same day: `ConsultationEncounterTriagePgIntegrationTest`, `ConsultationMissedCallPgIntegrationTest` and `QueueCallsPgIntegrationTest` run once with `-Dmedicuria.test.runtime=jdk` and once with `=spring` on a fresh database each time: 9 tests pass on each. The two recordings (`-Dmedicuria.test.http.record`) hold 25 requests each and are identical in method, path, request body, status, compared headers and response body once ids and times are masked. **With the first workflow merged in (triage, sign and send, doctor's queue, consultation), same day:** `TriageSignAndSendPgIntegrationTest` and `ConsultationOneTicketPgIntegrationTest` now start their server through `ClinicalTestServer` too. The five classes run once per runtime on PostgreSQL 18.6 as the restricted role: 49 tests pass on each. Each recording holds 155 requests (27 operation and status pairs: commands, the handoff and assessment reads, the triage board, queue entry, moves, calls, start, finish and their refusals). 153 are identical once ids, times and digests are masked. The other two are one test that sends START and NO_ANSWER for the same ticket at the same moment: one is accepted and the other is answered 409 stale_revision on both runtimes, and which one wins is not fixed. The browser-driven triage journey (`TriageSyntheticFlowPgIntegrationTest`) has not been run on the Spring runtime.

**In CI.** The triage lane (`.github/workflows/m03-triage-pg18.yml:105`) runs once per runtime; a new job runs the comparison and uploads both transcripts. Stage 2 adds the same run against two containers.

**Blocks the switch:** any difference in status, body, listed headers or database effect; any request answered by one runtime and dropped by the other. **Does not block,** if listed here and signed by the reviewer: `Date`, `Server` and connection headers; the wording of refusals that the JDK server or Tomcat issue before any handler runs (a malformed request line), provided both refuse.

## 5. Risks specific to this code

| # | Risk | Evidence | Handling |
|---|---|---|---|
| R1 | Order of answers. A rejecting security filter, or Spring MVC's own 404/405/415, would change codes; gates must answer before authentication | `TriageCommandHttpHandler.java:78-81`; `PCR:294` | Adapter ahead of MVC; security never rejects |
| R2 | Tomcat may answer before the handler (inferred, untested): 8 KB default header limit against a legal 8,192-character bearer; duplicate or invalid `Content-Length`, `Expect`, `Transfer-Encoding`, which handlers judge today | `BearerAdmission.java:18-20`; `TriageCommandHttpHandler.java:43-52`; `ops/.../application.yml:7` | Corpus decides; raise the limit |
| R3 | Handlers count header values (`size()!=1`) | `TriageCommandHttpHandler.java:46-51` | Adapter copies every value, unmerged |
| R4 | Existing JDBC refuses a connection already in a transaction and sets its own isolation and timeouts; 6 serializable and 11 advisory-lock uses depend on that scope | `TriageJdbcPersistence.java:18-22`; `ScopedDbTransaction.java:8` | No `@Transactional` or transaction-aware proxy on existing code |
| R5 | Row-security variables are safe on pooled connections only because they are transaction-local | `PooledDataSource.java:13-15` | Keep them so |
| R6 | The port must not open after a refusal; workers must not start twice | `PCR:513-518`; `PCR:309`, `:330`, `:388`, `:392` | Assemble before Spring runs |
| R7 | Tomcat's 200 default threads against 16 connections and a 10-second wait; the facility queue opens up to 8 parallel reads per request | `PooledDataSource.java:25-29`; `cc/triage/TriageFacilityQueueHttpHandler.java:23`, `:80` | Pin 32 threads |
| R8 | Memory and start time: 96 MB today; Spring services get 180 s to start, clinical-core 60 s | `secrets.sh:155`; `ops/Dockerfile:15`; `ccs/Dockerfile:14` | Measure in stage 2 (Q5) |
| R9 | Two CI lanes compile `src/main` with no classpath and already fail on `main` (longitudinal lane, run 48846750666: `package com.zaxxer.hikari does not exist`; the other lane's log was not read) | `tools/check_java_security.sh:5`; `tools/check_longitudinal.sh:12`; `PooledDataSource.java:3` | Use the Maven classpath, as `tools/check_m03_triage_java25.sh:10-15` |
| R10 | Other commands run classes from the same plain jar | `syn/compose.e2e.yaml:305`; `syn/init/probe-clinical.sh:20`; `syn/init/seed-clinical.sh:14` | Keep the plain jar and `-cp`; no Boot fat jar |
| R11 | Builds download dependencies; no lockfile or offline repository was found | `ccs/Dockerfile:6`; `syn/up.sh:44-45` | First build after stage 1 needs the network |
| R12 | Reading gate flags through Spring's settings would let a system property or yml open a gated module | `ModuleGate.java:23-29` | Gates keep reading the process environment |
| R13 | The demo runs the synthetic class; parity there does not prove the production class | `syn/compose.yaml:138-141` | Both are in the suite |

Checked and absent (grep over `ccs/src/main`): custom TLS, mutual TLS, virtual threads, `ThreadLocal`.

## 6. What must not change (reviewer's checklist)

- [ ] Paths: the 36 routes and 65 probes (`PCR:345-382`, `:407-472`) and the 16 synthetic prefixes reach the same handlers.
- [ ] Status codes, and their order, per handler.
- [ ] Error bodies `{"status":N,"code":"…"}` and every code string (`ClinicalResponse.java:26`).
- [ ] Response headers (`ClinicalResponse.java:13-21`; `STR:284`).
- [ ] Permission strings: no string literal changes in handlers or gateways (`git diff`).
- [ ] Audit records: same rows and digest chain; clock still cut to microseconds (`PCR:144`).
- [ ] Outbox rows: same transaction as the change; one set of relays running.
- [ ] Row-level security: restricted-role checks at start (`PCR:70-76`, `:176-179`); `app.*` set per transaction; forced-RLS tests green.
- [ ] Issue #71: a closed gate answers 503 `module_not_authorized` before authentication; flags come from the environment only.
- [ ] Start-up refusal codes and exit 78.
- [ ] Nothing under `ccs/db` changes; no new container on demo or live; no Kafka; no service split.
- [ ] Acceptance registers updated in the same pull request; `python3 tools/verify_module_acceptance.py` run (AGENTS.md).

## 7. Order relative to the workflow fixes

Workflow fixes never wait. They land on the current runtime and, because both runtimes host the same handler objects, run on both.

| Stage | In parallel with triage and consultation fixes? | Rule |
|---|---|---|
| 0 | Yes | New test files only |
| 1 | Yes | Both touch `PCR` and `STR`: the migration edits only `start()` and `main()`, fixes only `assemble()`. One writer at a time on these two files |
| 2 | Yes | Deploy overlay only |
| 3 | Yes | Never in the same deployment as a workflow fix, so a regression has one cause |
| 4 | Statistics, facility, registration: yes. Triage: wait | Same 12 handler files; convert once the fixes are merged and deployed |
| 5, 6 | After stage 3; serialize with fixes | They edit `assemble()` |
| 7 (versions) | Yes | Separate service |

## 8. Open questions for the owner

- **Q1.** Does stage 3 (Spring Boot hosting the unchanged handlers) count as "runs on Spring Boot" for go-live, with controllers following?
- **Q2.** Keep the pinned-key verifier inside Spring Security (recommended; it is a release control), or replace it with Spring's standard verification, changing key rotation and claim rules?
- **Q3.** No service ships actuator. Add actuator health for clinical-core on a port that is not exposed, or keep `/health/*` as the health contract?
- **Q4.** Stage 3 moves all 36 routes together, gated modules included (code unchanged). Is a transport-only change acceptable under Issue #71 without new external authorization? Likewise for restyling those 7 handlers in stage 4.
- **Q5.** May clinical-core's memory rise from 96 MB to the 128 MB the Spring services have, on the demo and the live server?
- **Q6.** staff-signin: version alignment only for now (recommended), or full Spring Boot before go-live?

## Not verified

- Nothing was compiled or run: enforcer convergence with the new starter, Tomcat's handling of malformed requests, memory and start time.
- The JDK server's own 404 and its header and time limits: from JDK behaviour, not a test here.
- Found on the way, outside this migration: the production class builds the laboratory-programmes relay but never starts it (`PCR:394` vs `:489-493`); `ccs/src/test/java/org/medicuria/statistics/StatisticsAreasSettingsTest.java` uses JUnit in the folder that must not (`ccs/pom.xml:11-12`), which also breaks the R9 lanes.
