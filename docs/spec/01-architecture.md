# Architecture

How Medicuria is built. The detailed engineering plan and the current-state audit are in `docs/engineering/backend-target-architecture-plan-2026-12-12.md`; the clinical-core migration steps are in `docs/engineering/clinical-core-spring-boot-migration.md`. Architecture v2.1 (frozen) remains the reference for detail not repeated here, except where this file decides otherwise.

## 1. Stack (fixed by the owner)

| Part | Choice | Version pin |
|---|---|---|
| Backend | Java with Spring Boot: Spring MVC controllers, Spring Security resource server, Spring JDBC on HikariCP | Java 25 LTS, Spring Boot 4.1.2 |
| Database | PostgreSQL, one database per service, plain SQL migrations (`V###` versioned, `R###` runtime role files) | 18.6 |
| Web | Next.js and TypeScript; a front end and backend-for-frontend (pages, session, proxies) with no business rules and no SQL in new code | Next 16.4.5, React 19.3.1, Node 26 LTS |
| Phone apps | Expo / React Native: staff app and patient app | Expo 58.0.23, React Native 0.88.1 |
| Durable hand-offs | Transactional outbox in PostgreSQL, delivered by a relay; consumer inbox for deduplication | — |
| Sign-in | Staff ID plus password or PIN through the staff sign-in service and the platform's own OIDC issuer | — |

Version pins come from the frozen stable release policy (`docs/authority/MEDICURIA_STABLE_RELEASE_POLICY_2026-11-06.md`). That policy also lists Kafka, Keycloak, Redis and a gateway as targets; **those are not used** (owner decisions of 12 December).

**Not used, unless a real, measured need is shown and the owner agrees:** Kafka and Debezium, Redis, Kong or another API gateway product, Keycloak, Kubernetes as the default, service splits, event sourcing, a command bus, CQRS outside the few read models named below, separate read databases.

## 2. Services

- About 20 Spring Boot services, one per domain area (scheduling, pharmacy, billing and operations, HR and payroll, privacy, portal, programmes, and others), each with its own database and restricted runtime role.
- **clinical-core** stays one deployable application, a modular monolith with enforced module boundaries (registration, triage, encounters and beds, notes, observations, allergies, medication, dose administration, nursing, laboratory, imaging). This keeps one transaction boundary for linked safety decisions.
- **Every backend process must run on Spring Boot.** Remaining moves (backend plan, phase B):
  - clinical-core handlers still use the old JDK handler interface behind an adapter; they move to Spring MVC controllers one module at a time, triage and consultation first, with byte-for-byte parity proof;
  - clinical-core token checking moves to Spring Security after that;
  - staff sign-in runs on Spring Boot but needs a connection pool, Spring Security and a place in the production chart;
  - analytics-feed and audit-relay are plain Java programs;
  - identity administration (jobs, grants, sessions, break-glass) lives in the Next.js app with direct database access; it moves to a Java identity service (decision D2 open; staff login and session cookie may stay in the web app);
  - the demo-only OIDC issuer is plain Java (demo only, last).
- No new backend in another language, and no new business logic or SQL in the web app.

## 2a. Target shape and enforcement (owner decision, 13 December 2026)

Decision record: `docs/architecture/decisions/ADR-backend-shape-2026-12-13.md`. The services above are grouped into **six Spring Boot deployables**, each a modular monolith with one database and a schema per module:

| Deployable | Contains |
|---|---|
| clinical | clinical-core, pharmacy, scheduling, content, privacy, referrals, specialty, nutrition, programmes |
| operations | operations-core, insurance, HR and payroll, analytics |
| identity | staff sign-in and the M33 administration moved out of Next.js |
| evidence | audit-core, audit-relay |
| portal | portal-core |
| platform | M38, M35, M39, M40 |

- Every module, package and table has exactly one owner, recorded in `registers/module-boundaries.d/<service>.json`. A module reaches another only through that module's `api` package (declared in `dependsOn`) or through outbox events; it never reads or writes another module's tables.
- `tools/check_module_boundaries.py` and `tools/check_backend_runtimes.py` run in CI (`.github/workflows/architecture-boundaries.yml`). Today's breaches are frozen in `registers/module-boundaries-baseline.json` and `registers/backend-runtimes-baseline.json`. A new breach fails; a fixed breach must be removed from its baseline in the same change, so the lists only shrink.
- ArchUnit may be used as a test-only dependency to enforce the same rules inside Java. Spring Modulith is not adopted.
- Merging deployables happens in the order of the decision record; until then the services run as they do today.

## 3. Data and integrity

- Every tenant-owned record carries the tenant and facility and a stable opaque ID. Foreign keys and uniqueness are tenant-scoped so a record cannot point into another tenant.
- **Row-level security is forced** on every table; services connect with a restricted runtime role that cannot bypass it. This is never a setting.
- Versions are enforced by conditional writes; a stale version is refused.
- Signed notes are never overwritten; amendments reference the preserved signed version. Clinical effective time is kept apart from recording time.
- Dose records, payments, posted ledger entries, verified results and audit are only ever added to; corrections are reversals or linked amendments.
- Patient sex is male or female. A missing value is allowed only for emergency or mass-casualty registration and is stored as empty, never as a third code. Database checks enforce this for new rows; old rows are not rewritten. (This replaces the "unknown demographics" wording of architecture v2.1 §6 for sex.)
- Emergency registration never requires an invented name or birth date.
- A merged migration is never edited; a change is a new migration. Migration numbers are unique per service.
- Hospital reference data (drug lists, stock lists) is never deleted; removal is a status change. Database triggers enforce it for the drug lists.

## 4. Transactions, audit and outbox

- Every state change writes its audit record in the same transaction.
- A durable hand-off to another service is written to the outbox in that same transaction; if either fails, nothing is committed.
- Refused or failed actions are recorded on an independent path, so a rollback does not erase the evidence.
- Reads and exports of patient data are recorded before disclosure; an export fails closed if the record cannot be written.
- Retried commands carry a key; the same key returns the original result and never a second effect.

## 5. Clinical safety execution rules

Kept from architecture v2.1 §7 and §22:

- A per-patient safety row with a safety revision is locked before reading safety inputs (allergies, active medicines, relevant results, pregnancy, demographic corrections). Locks are taken in a stable order; no remote call is made while a database lock is held.
- Each committed medication decision records the input versions, missing inputs, rule package and any override evidence. A new relevant fact puts affected orders into review.
- Pharmacy release uses a one-use release ticket bound to the current safety revision and order version; a lost reply is resolved by asking again by dispense ID, never by issuing a second ticket. These are system steps, not extra people: the doctor still prescribes and the pharmacy sees it.
- Dispensing and administration repeat their own current-state checks.

## 6. Events and read models

- Events are used where a fact in one service must change another, or where polling wastes resources or delays safety information. Point-in-time decisions stay synchronous: consent decisions, clinical content lookups, existence checks, bedside device verification.
- Delivery is PostgreSQL-based: one shared relay library (lease, fence, retry, dead letter, metrics) replacing about seven hand-built relays; per-consumer delivery rows so one event can have several consumers; outbox retention. A broker is considered only when a measured need appears (decision D1, settled by the owner: outbox, not Kafka).
- An event catalogue with JSON schemas and AsyncAPI documents and one naming convention.
- Priority flows: undelivered safety escalations to notifications (blood reaction, bedside mismatch, imaging critical finding, nursing escalation); payment clearance as an event instead of a 5-second poll; billable-service events instead of billing reading clinical tables; facility settings changed; roster published; one "notification requested" contract; staff sign-in audit to the audit service.
- Consumers deduplicate in the same transaction as their effect, detect version gaps and quarantine bad events. A replay never resends notifications, charges or dispenses.
- Read models only where reads hurt: the triage queue, the payment clearance display, statistics. Everywhere else commands and queries share tables.

## 7. Identity, privacy and access

- Staff sign in with their staff ID and password or PIN (`docs/specs/SPEC-staff-id-and-pin.md`, approved 9 December). Lockout and rate limits are settings.
- Access is role-based with context: 39 jobs define what a person can do; the assignment (facility, department, ward, shift, care team) defines where and for whom. Permissions are checked on the server; the web only hides what the server would refuse.
- A dashboard never shows or fetches a panel, count or record its viewer may not see.
- Patient consent is enforced on the server.
- Emergency access: 30 minutes by default (a setting two people approve) for one patient, reason required, visible banner, use recorded, reviewed afterwards by a different person (`docs/specs/SPEC-emergency-access.md`).
- Nobody approves or grants something for themselves. Separation-of-duties job combinations that are refused are a hospital setting, seeded by the job-roles specification.
- No real credentials, keys or patient data in code or commits; the repository is public.

## 8. Offline and hybrid working

Offline or hybrid is the target from day one (owner, 9 December).

- Three cases are kept apart: internet down (the hospital server keeps working on the hospital network), hospital server unreachable, and a single device disconnected.
- Each mutable record has one authoritative site and ownership epoch; ownership moves only with fencing and reconciliation.
- Disconnected devices keep allow-listed drafts and captures, encrypted, with minimal patient data, enrolment and expiry. A pending command is shown as pending and is re-checked when it arrives; an offline prescription is never shown as centrally authorised.
- Synchronisation uses stable IDs, checkpoints, deduplication and explicit conflicts. No silent last-write-wins for clinical decisions.
- Existing decision records: `docs/architecture/decisions/ADR-M38-offline-sync.md`, `ADR-M38-device-client.md`.

## 9. Deployment

- **Default:** one on-premises installation per hospital, many hospitals in total, installed with the deployment manager. Multi-cell fleet operation (architecture v2.1 §3 and §24) is an option of the tenant and cell fleet module, not the default. Decision records: `ADR-M39-fleet-control-plane.md`, `ADR-M40-reliability-recovery.md`.
- **Demo:** https://medicuria.hospital:13443, docker compose on the development computer; procedure in `AGENTS.md`.
- **Live:** app.medicuria.com on the Contabo server, docker compose with release folders; procedure in `AGENTS.md`.
- Backups before every live change; restore approved by a second person; a restore drill on the target topology is still to be done.

## 10. Domain boundaries (backend plan, phase E)

- clinical-core gets a small kernel package for shared helpers; its three package cycles are broken; dependency rules are checked in CI.
- Patient merge: each module registers what it holds for a patient, instead of the merge code knowing about 40 tables.
- One shared platform library for cell placement, facility settings and time zone, ending about 18 drifting copies.
- Billing receives billable-service events instead of reading clinical tables in another database (today it reads about 14).

## Open decisions for the owner

- D2: identity administration moves to a Java service; staff login and session cookie stay in the web app (recommended).
- D3: approve the build and test tools springdoc, an OpenAPI linter, a breaking-change diff and ArchUnit.
- D5: delete the 8,000-line demo-only fake backend in the web app once the demo runs fully on real services.
- Multi-factor sign-in for privileged administrators.
