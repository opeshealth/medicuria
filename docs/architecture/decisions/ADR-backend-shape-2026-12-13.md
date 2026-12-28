# ADR: Backend shape: Spring Boot modular monolith, API first, domain-driven

Status: accepted (owner, 13 December 2026: "Yes, approve both")
Replaces: all earlier plans for the backend.

## Context

The owner requires every Medicuria backend to be built in Java Spring Boot, API first, run as a product, as a modular monolith designed domain-driven, and wants this *ensured*. Three read-only audits of `main` 0beb9f31d (13 December) found the following.

- **Runtimes.** 18 Java services meet the Spring Boot standard. clinical-core runs its 36 handlers through `LegacyHandlerServlet` with its own token check and hand-wired Hikari; staff-signin has no Spring Security and no pool; analytics-feed, audit-relay, m13-feed-relay and nutrition-delivery are plain `main` programs; the demo OIDC issuer is a JDK HTTPS server. The M33 identity admin, session, replay and security-audit stores run in Next.js with `pg` (about 1,000 lines of SQL). NEWS2 is computed only in the browser.
- **API.** 65 OpenAPI 3.1 files, 1,313 operations; 970 of 1,159 Spring routes have a contract (84%). No contract: portal 52, operations 96 (M14, M15, M36, M29, billing relay, M27 evidence, M31), M33 identity 26, specialty 19, clinical-core about 36, referrals 9, staff-signin 8. 43% of operations describe no success response; 1.4% have an example; 8 contracts are generated from Java. 7 error shapes in contracts, 3 at runtime, none RFC 9457; 3 idempotency styles; 4 paging styles; 11 security-scheme names; no linter, no breaking-change check.
- **Topology and domain.** About 26 processes, 21 databases plus identity, about 25 synchronous service-to-service calls with cycles, cross-database reads and writes through granted logins (billing reads 16 clinical and pharmacy tables). Inside clinical-core: package cycles, handler-to-handler imports, other modules' tables read directly. Only triage has a real aggregate. No boundary enforcement anywhere.

## Decision

1. **Six deployables, each one Spring Boot application with one PostgreSQL database and one schema per module.**

   | Deployable | Modules (today's services) | Kept separate because |
   |---|---|---|
   | clinical | clinical-core, pharmacy, scheduling, clinical-content, privacy, referrals, specialty, nutrition, programmes | they call each other synchronously today |
   | operations | operations-core, insurance, hr-payroll, analytics | a stuck payroll run or report cannot stop clinical work |
   | identity | staff-signin, M33 access admin (moved out of Next.js) | credentials and signing keys |
   | evidence | audit-core, audit-relay | the audit store stays independent of what it records |
   | portal | portal-core | patient-facing, internet-exposed |
   | platform | cell-lifecycle (M39), reliability (M40), offline-sync (M38), integration-management (M35) | must run when the application deployables are down |

2. **Modules are bounded contexts.** A module owns its schema, tables, invariants and outbox. Other modules use only its published Java API (`..api` package), its HTTP contract or its outbox events, never its tables or internal classes. Each former service keeps its own restricted runtime role and connection pool, so PostgreSQL itself refuses a cross-module read. Remaining cross-module reads become published views, each listed with an issue and an expiry date.
3. **Every backend process is a Spring Boot application**: Spring MVC `@RestController`s, Spring Security resource server, Spring JDBC on Hikari. Workers are Spring Boot non-web applications. No business rule and no SQL in the web app; it is a front end and proxy.
4. **API first, API as a product.** The OpenAPI 3.1 contract is written before the handler and the screen, by hand; generators may only check. One standard for every contract (`docs/api/STANDARD.md`): `/api/v1` paths and semantic contract versions; response schemas and examples; RFC 9457 `application/problem+json` errors (the existing `error`/`code` fields kept during the change); `X-Request-ID` passed through and returned; one `Idempotency-Key` header (`commandId` accepted as an alias until retired); cursor paging `{items, nextCursor}`; four security-scheme names; `Deprecation` and `Sunset` headers; no breaking change without a new version.
5. **Domain-driven inside each module.** Aggregates hold their invariants in the domain layer; handlers and SQL do not decide rules. One ubiquitous language per context, recorded in the module registry (for example: visit = encounter, patient = `patient_id`).
6. **Enforced by CI, not by documents.** Each check starts from today's violations as a baseline that may only shrink:
   - `registers/module-boundaries.d/*.json`: module → deployable, packages, schema, owned tables, published API and events, allowed dependencies, temporary exceptions;
   - ArchUnit 1.5.1, test scope only (approved by the owner on 13 December, closing decision D3 for ArchUnit; Spring Modulith is not adopted): no package cycles, only `..api` and kernel imports across modules;
   - `tools/check_module_table_ownership.py`: SQL touching another module's tables and unregistered cross-module `GRANT`s fail;
   - `tools/check_api_standard.py`: route ↔ contract parity for every service, the standard above, and a breaking-change comparison against the merge base;
   - `tools/check_backend_runtimes.py`: no backend `main` outside Spring Boot, no `com.sun.net.httpserver`, no `DriverManager`, no `pg` in `apps/web`, no backend in another language under `services/` (baseline `registers/backend-runtimes-baseline.json`).

## Migration order (each step is one pull request that proves behaviour unchanged)

1. This ADR, the module registry, the audit reports and the checks with baselines.
2. staff-signin: Hikari and Spring JDBC, then Spring Security, Helm and `images.json`.
3. analytics-feed, audit-relay, m13-feed-relay, nutrition-delivery as Spring Boot non-web applications; pooled data sources for the operations capture workers.
4. clinical-core handlers to `@RestController`, one module per pull request, triage first; then Spring JDBC; then Spring Security resource server.
5. clinical-core kernel package; break the package cycles.
6. Shared platform library and a root Maven build.
7. operations deployable: one process on the existing databases, then one database with a schema per module.
8. clinical deployable the same way, pharmacy first; billing's direct reads replaced by events, grants revoked.
9. identity deployable (M33 out of Next.js), evidence, portal, platform.
10. Contracts: close the missing routes, response schemas, examples, problem+json, paging and idempotency, recorded checks against running services for every workflow.

## Open decisions for the owner

- Which OIDC issuer production uses (the repository has none for production; the demo issuer also runs on live).
- Whether the Go deployment manager may stay in Go.
- About 160 files referenced from nowhere (including a 79-file copy of scheduling inside clinical-core): remove or keep.

## Consequences

Fewer processes and databases to install in each of the 100+ hospitals; one transaction where linked clinical safety decisions need it; module boundaries checked on every pull request instead of by review. Merging is staged and reversible: until a schema move, each module keeps its database and role.

## Note 2026-12-28: three files named above do not exist

The decision stands as written. These files were never made or are not in the repository:

- `docs/api/STANDARD.md`: the contract rules are in [the API page of the specification](../../spec/02-api.md).
- `tools/check_module_table_ownership.py`: use of another module's tables is checked by `tools/check_module_boundaries.py`.
- `tools/check_api_standard.py`: not built. No single check covers every contract, and none looks for breaking changes; some contracts are compared with the code by their own tests.

## Addendum 2026-12-19: staff accounts and roles move into the identity deployable

Owner decision (19 December 2026, through the coordinator): staff account and role steps are built in `services/staff-signin`, the Spring Boot
home of the identity deployable, instead of the web app's screens route that ran SQL itself.

- `StaffAdminController` (back-channel, form-encoded, contract `contracts/openapi/medicuria-staff-signin-v1.yaml`, paths `/internal/workforce/...`):
  account Suspend, Close (apply at once, they only take access away), Reactivate and Change job or department (proposed, applied by a second
  person), role New / Propose a change, Approve or Refuse (second person), Retire (status only).
- The rules sit in the identity database, as before: `services/identity/db/m33_account_lifecycle_v1.sql` (listed in `MANIFEST.sha256`, applied
  after `m33_screens_v1.sql`). Each step checks the person's M33 authority, refuses anyone acting on their own account or approving their own
  proposal, writes the hash-chained `m33_screens_audit` and an `m33_outbox` row in the same transaction, and replays the same command id.
- The identity tables stay in the identity database (not the sign-in database), so no `services/staff-signin/db/migration` file was needed;
  V406 is left free.
- The web route `app/api/identity-and-access/screens` keeps its existing reads and steps; it switches to proxying these new paths after the
  build freeze. Until then the drawn Suspend, Reactivate, Change job, Close and role steps stay off with their reason.

## Addendum, 19 December 2026: build once, deploy by pulling

The six deployables are built once per merged commit by GitHub Actions and published as images to the GitHub
container registry; demo, live and hospital servers pull those images by commit and never compile. Each pull
request passes `release-gate.yml`, which includes `tools/check_migration_order.py`: migration numbers are unique per
service, a new one is always above the highest on `main`, and a merged one is never edited. Hospitals get a
scheduled monthly release plus urgent fixes, applied outside clinic hours with a backup first and rollback to the
previous release. See `docs/operations/RELEASE-AND-DEPLOY.md`.
