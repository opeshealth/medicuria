# Architecture

How Medicuria is built, checked against the code on 28 December 2026. **Section 2 is what runs today, section 2a is where it is going.** What is not reached yet is marked "target".

## The parts in one picture

```mermaid
flowchart TB
  subgraph People
    B[Staff browser]
    P[Staff phone app]
    Q[Patient browser or phone]
  end
  E[tls-edge: the one public door]
  W["web (Next.js): pages, session, proxies"]
  I[oidc-issuer: tokens]
  L["staff-signin: staff ID, password, PIN"]
  subgraph Services["Services (Java, Spring Boot)"]
    C["clinical-core: patients, triage, care, laboratory, imaging, prescriptions, wards"]
    O["operations-core: billing, stock, purchasing, theatre, blood, mortuary, messages, documents, settings"]
    H[pharmacy-core]
    R[hr-payroll-core]
    S[scheduling-core]
    V[privacy-core]
    N["portal, referrals, insurance, nutrition, specialty, programmes, content"]
    X["offline-sync, integration, fleet, reliability"]
  end
  A["audit-relay, then audit-core"]
  F["analytics-feed, then analytics-core"]
  D[("PostgreSQL 18.6: one database per service")]
  B & P & Q --> E --> W
  E --> I
  I --> L
  W --> Services
  W --> A
  W --> F
  Services --> D
  D -. "read-only: audit rows" .-> A
  D -. "read-only: event type and time" .-> F
```

Every action takes the same road: **screen, web proxy, service (checks the right, applies the rule), table, audit record**. The web app shows and asks. The service decides.

## 1. Stack (fixed by the owner)

| Part | Choice | Version pin |
|---|---|---|
| Backend | Java with Spring Boot: Spring MVC, Spring Security resource server, Spring JDBC on HikariCP. Exceptions: end of section 2 | Java 25 LTS, Spring Boot 4.1.2 |
| Database | PostgreSQL, one database per service, plain SQL migrations (`V###` versioned, `R###` runtime role files) | 18.6 |
| Web | Next.js and TypeScript; a front end and backend-for-frontend (pages, session, proxies) with no business rules and no SQL in new code | Next 16.4.5, React 19.3.1; Node 24 in the web image; the checks use 22, 24 and 26 |
| Phone apps | Expo and React Native. `apps/workforce-mobile` is the staff app for every job; `apps/staff-mobile` is an older small app (gate attendance, offline queue); `apps/patient-mobile` is the patient app | Staff app: Expo 58, React Native 0.88. The two others: Expo 54, React Native 0.81 |
| Durable hand-offs | Transactional outbox in PostgreSQL, delivered by a relay; consumer inbox for deduplication | — |
| Sign-in | Staff ID plus password or PIN through the staff sign-in service and the platform's own OIDC issuer | — |

The versions in use are the ones in the build files (`pom.xml`, `package.json`, the Dockerfiles). A pin changes only together with its tests.

**Not used, unless a real, measured need is shown and the owner agrees:** Kafka and Debezium, Redis, Kong or another API gateway product, Keycloak, Kubernetes as the default, service splits, event sourcing, a command bus, CQRS, separate read databases.

## 2. Services

Each service has its own folder in `services/`, its own database, and a login that can reach only that database. A service never opens another service's database, except the read-only links named in section 6.

| Service | Looks after | Modules |
|---|---|---|
| clinical-core | Patient record, triage and queue, wards and beds, notes, vital signs, allergies, prescriptions, doses, nursing, maternity, laboratory, imaging | M01, M03 to M12 |
| operations-core | Theatre, blood bank, billing, purchasing, stores, maintenance, transport, mortuary, hospital profile and settings, documents, devices, messages | M14, M15, M19, M21 to M23, M25, M27, M29, M31, M36, M37 |
| pharmacy-core | Dispensing and pharmacy stock | M13 |
| scheduling-core | Appointments, slots, waiting list, follow-ups | M02 |
| hr-payroll-core | Staff files, rosters, leave, pay, gate attendance | M24 |
| staff-signin | Staff ID, password, PIN, staff accounts, sign-in settings | M33 (sign-in) |
| privacy-core | Consent, disclosures, privacy requests | M32 |
| portal-core | Patient accounts, released results, messages from patients | M18 |
| referrals-core | Referrals and transfers of care | M16 |
| insurance-core | Payers, cover, claims | M20 |
| nutrition-core | Diets, meals, trays | M26 |
| specialty-core | Specialty clinics | M17 |
| programmes-core | Malaria, surveillance, health cover, exchange with OHN | Health programmes |
| clinical-content-core | Codes, medicine and test references, rule packages | M30 |
| analytics-core | Figures, statistics reports, exports | M28 |
| audit-core | The log of who did what | M34 |
| offline-sync-core | Offline devices, waiting entries, conflicts | M38 |
| integration-management-core | Connections to partners | M35 |
| cell-lifecycle-core | Several sites and their versions | M39 |
| reliability-core | Backups, restores, incidents, server health | M40 |

**Workers** have no pages of their own:

| Worker | Does |
|---|---|
| audit-relay | Copies the audit records of every service to audit-core, in order. Sources: `services/audit-relay/config/sources.json` |
| analytics-feed | Tells analytics-core that an event happened (identifier, type, time; never the content) |
| m13-feed-relay | Carries prescriptions and stops from clinical-core to the pharmacy |
| m07-nutrition-delivery | Carries allergies, ward, bed and diet to the kitchen |
| m33-grant-sync | Copies the jobs approved in the identity database to operations-core |

`content-client` and `privacy-client` are small shared libraries. `services/identity` holds the SQL of the identity database (jobs, rights, emergency access) and the grant sync; the web app reads and writes that database for the access pages.

**Not at the target yet.** `registers/backend-runtimes-baseline.json` lists 67 exceptions to the Spring Boot rule. The list may only get shorter. In it:

- clinical-core: 48 files still use an older request interface behind Spring Boot. New endpoints use Spring MVC ([decision](../architecture/decisions/ADR-clinical-core-spring-mvc-2026-12-19.md)). The nutrition delivery worker is a plain Java program from the same code.
- analytics-feed and audit-relay start as plain Java programs. So does the small gate listener of hr-payroll-core (`GateWitness`), which also uses the older interface.
- The administration of rights and the storage of sign-in sessions still run in the web app, with their own SQL (four files). Steps on staff accounts have moved to staff-signin.
- m33-grant-sync is written in JavaScript.

Not in the list: clinical-core and staff-signin check tokens with their own code, not with Spring Security. The token issuer of the compose installation (`deploy/synthetic/oidc-issuer`) is plain Java.

No new backend in another language, and no new business rule or SQL in the web app.

## 2a. Target shape and enforcement (owner decision, 13 December 2026)

**Two forms, one software (2 January 2027, not started).** A hospital will be installed as Simple, with few programs and one database, or as Enterprise, with separate programs and databases as today: [decision](../architecture/decisions/ADR-simple-and-enterprise-2027-01-02.md). The table below is the plan for which modules belong together.

[Decision record](../architecture/decisions/ADR-backend-shape-2026-12-13.md). The services above will become **six Spring Boot programs**, each a modular monolith:

| | Today | Target |
|---|---|---|
| Programs | 20 services and 5 workers, started one by one | 6 programs |
| Databases | One for each service, and one for identity | One for each program, with a schema for each module |
| Calls between modules | Over the network, some directly into another service's tables (read-only) | Inside one program, only through a module's published interface or events |
| State | Running | **Not started: nothing has been merged** |

| Deployable | Contains |
|---|---|
| clinical | clinical-core, pharmacy, scheduling, content, privacy, referrals, specialty, nutrition, programmes |
| operations | operations-core, insurance, HR and payroll, analytics (core and feed) |
| identity | staff sign-in and the M33 administration moved out of Next.js |
| evidence | audit-core, audit-relay |
| portal | portal-core |
| platform | offline-sync, integration-management, cell-lifecycle, reliability |

In force today:

- Every module, package and table has one owner, recorded in `registers/module-boundaries.d/<service>.json`. A module uses another only through its `api` package or through events, never its tables.
- `python tools/check.py` and the workflow `architecture-boundaries.yml` run `tools/check_module_boundaries.py` and `tools/check_backend_runtimes.py`. A new breach fails. A repaired one must leave its baseline in the same change, so the lists only shrink.
- The baseline still holds 239 breaches of module boundaries (`registers/module-boundaries-baseline.json`).
- ArchUnit is allowed for tests only; no service uses it yet.

## 3. Data and integrity

- Every tenant-owned record carries the tenant and facility and a stable opaque ID. Foreign keys and uniqueness are tenant-scoped so a record cannot point into another tenant.
- **Row-level security is forced** on tables with hospital records; services connect with a restricted runtime role that cannot bypass it. This is never a setting. A few technical tables without patient or staff data are not forced; each is named with its reason in `deploy/synthetic/init/force-rls-allowlist.txt`, and the installation refuses any other.
- Versions are enforced by conditional writes; a stale version is refused.
- Signed notes are never overwritten; amendments reference the preserved signed version. Clinical effective time is kept apart from recording time.
- Dose records, payments, posted ledger entries, verified results and audit are only ever added to; corrections are reversals or linked amendments.
- Patient sex is male or female. A missing value is allowed only for emergency or mass-casualty registration and is stored as empty, never as a third code. Database checks enforce this for new rows; old rows are not rewritten.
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

Binding for prescribing, dispensing and giving medicines:

- A per-patient safety row with a safety revision is locked before reading safety inputs (allergies, active medicines, relevant results, pregnancy, demographic corrections). Locks are taken in a stable order; no remote call is made while a database lock is held.
- Each committed medication decision records the input versions, missing inputs, rule package and any override evidence. A new relevant fact puts affected orders into review.
- Pharmacy release uses a one-use release ticket bound to the current safety revision and order version; a lost reply is resolved by asking again by dispense ID, never by issuing a second ticket. These are system steps, not extra people: the doctor still prescribes and the pharmacy sees it.
- Dispensing and administration repeat their own current-state checks.

## 6. Hand-offs between services

A service reaches another in one of three ways. Chain by chain, with times and what happens on failure: [how the modules talk](../architecture/HOW-MODULES-TALK.md).

1. **It asks, and waits for the answer.** Used when the answer decides the next step: is this paid, is this person on shift, is this account active.
2. **It writes an event in its outbox**, in the same transaction as the change. A relay sends it afterwards and tries again until it arrives. Used for alerts and for work that another department must do.
3. **It is read by a worker** through a read-only database login. Used for the log, the figures and the billing of clinical work only.

```mermaid
sequenceDiagram
  participant D as Doctor's screen
  participant C as clinical-core
  participant B as operations-core (billing)
  participant H as pharmacy-core
  participant M as operations-core (messages)
  D->>C: Sign prescription
  C->>C: Save order, audit record and outbox event together
  C-->>H: Relay carries the order to the pharmacy queue
  B->>C: Capture reads the order (read-only) and makes the charge
  H->>B: Is it paid?
  B-->>H: Paid, insured, exempt or not paid
  H->>H: Hand over the medicine, audit record
  C-->>M: Relay carries an alert or a question to a person
```

| From | To | What | Code |
|---|---|---|---|
| clinical-core | pharmacy-core | Prescriptions, changes, stops | `FeedRelay` in pharmacy-core |
| clinical-core, pharmacy-core | operations-core billing | Work to charge | read-only capture, `services/operations-core/db/source-authority` |
| clinical-core | operations-core billing | Is the test or scan paid? | `ServicePayment` |
| pharmacy-core | operations-core billing | Is the medicine paid? | `MedicinePayments` |
| clinical-core | operations-core messages | Results ready, critical values, urgent patients, incidents, reminders | the `...Relay` classes of each module |
| clinical-core | operations-core theatre | Caesarean call | `CaesareanTheatreRelay` |
| operations-core theatre | clinical-core wards | Operation moved or cancelled (clinical-core asks once a minute) | `TheatreChangeRelay` |
| clinical-core | privacy-core | Consent to collect later after an emergency | `EmergencyConsentRelay` |
| clinical-core | scheduling-core | Identity proofs cancelled by a merge | `PatientProofRevocationRelay` |
| clinical-core | programmes-core | Laboratory evidence, merges to report to OHN | `LabProgrammeRelay`, `PatientOhnMergeRelay` |
| clinical-core | nutrition-core | Allergies, ward, bed, diet | `AllergyDelivery`, `ContextDelivery` |
| hr-payroll-core | clinical-core, operations-core | Who is on shift | `ShiftAuthority`, `ShiftAuthorityFeed` |
| insurance-core | programmes-core | Submitted claims | `ClaimProgrammesRelay` |
| insurance-core, referrals-core | operations-core messages | Reminders on cases that wait too long | `RegisterReminderRelay` in each |
| specialty-core | operations-core billing | Specialty sessions to charge | `SpecialtySessionRelay` |
| portal-core | clinical-core, operations-core | The patient's choices on care team and SMS | `PortalEventRelay` |
| every service | audit-core | Audit records | `audit-relay` |

Rules for every hand-off:

- The event identifier is the retry key. The receiver ignores a second copy.
- An event is claimed with a lease, so two copies of a relay never send it twice at the same time.
- An outage never loses an event. It waits.
- A relay without its address and login does nothing. The links are made by the scripts in `deploy/synthetic/init/`; `deploy/synthetic/check-links.sh` says which are missing.
- A message to a staff member carries no patient name or measured value. The reader opens the record, where rights apply. One message names a medicine: the one telling the prescriber that the pharmacy did not supply it.

**Target:** one shared relay library, an event catalogue, and events in place of the read-only billing capture.

## 7. Identity, privacy and access

Jobs, assignments and rights: [07-jobs-and-rights.md](07-jobs-and-rights.md). Protection of each part: [08-security-and-privacy.md](08-security-and-privacy.md). What matters for the architecture:

```mermaid
sequenceDiagram
  participant P as Person
  participant W as Web app
  participant I as oidc-issuer
  participant L as staff-signin
  participant S as Any service
  P->>W: Open the hospital address
  W->>I: Ask for a sign-in
  I->>L: Show the sign-in page
  P->>L: Staff ID, password or PIN
  L-->>I: Checked
  I-->>W: Token with the person's rights, valid 15 minutes
  W->>S: Request with the token
  S->>S: Check the token and the right
  W->>I: Renew while the person works (12 hours by default)
```

- The web app renews the token, and the account is checked again each time. After a sleep of the device, or a closed browser, the sign-in goes on within the hospital's minutes without use (`m33.screenLock.idleMinutes`); a locked screen still needs the PIN. After 12 hours (a setting, 1 to 24) the person signs in again. The staff phone app cannot renew yet: the person signs in again after 15 minutes.
- A person works in one or more jobs, and where and for whom is given by the assignment. Permissions are checked on the server; the web only hides what the server would refuse.
- A dashboard never shows or fetches a panel, count or record its viewer may not see.
- Consent and refusals are recorded in privacy-core. Whether a missing consent closes the record is a setting, off by default. The check itself is done on the server, never on the screen.
- Emergency access: 30 minutes by default (a setting two people approve) for one patient, reason required, visible banner, use recorded, reviewed afterwards by a different person ([specification](features/SPEC-emergency-access.md)).
- Nobody approves or grants something for themselves. Separation-of-duties job combinations that are refused are a hospital setting.

## 8. Offline and hybrid working

**Target:** offline or hybrid working from day one. It is **not proven end to end** yet ([not proven](12-not-built-not-proven.md)).

- Three cases are kept apart: internet down (the hospital server keeps working on the hospital network), hospital server unreachable, and a single device disconnected.
- Each mutable record has one authoritative site and ownership epoch; ownership moves only with fencing and reconciliation.
- Disconnected devices keep allow-listed drafts and captures, encrypted, with minimal patient data, enrolment and expiry. A pending command is shown as pending and is re-checked when it arrives; an offline prescription is never shown as centrally authorised.
- Synchronisation uses stable IDs, checkpoints, deduplication and explicit conflicts. No silent last-write-wins for clinical decisions.
- Decision records: [synchronisation](../architecture/decisions/ADR-M38-offline-sync.md), [device client](../architecture/decisions/ADR-M38-device-client.md).

## 9. Deployment

- **One installation per hospital**, on the hospital's own server, with docker compose. Files: `deploy/synthetic/`. The word "synthetic" is an old name; the same files install a real hospital.
- One image per service and commit. GitHub can build them and the server then downloads them; while the workflows on GitHub do not run, the server makes them itself, one at a time, from the same commit (`deploy/live/build-images.sh`).
- Optional parts: a second database copy with failover (`compose.ha.yaml`), two copies of the busiest services (`compose.scale.yaml`), a local picture archive (`deploy/pacs`).
- A Helm chart exists (`deploy/production/chart`). A workflow checks it; it has not run a hospital.
- Managing several sites (tenant and cell fleet module) is an option, not the default.
- How to install, update, go back, back up and restore: [09-operations.md](09-operations.md).

## 10. Connections to partners and machines

"In the code" means the program part exists. **None of these has been tried with the real partner or machine.**

| Connection | Part that does it | In the code | Missing |
|---|---|---|---|
| OHN, the national health network | programmes-core | Sending, retry, feedback, Health ID requests | The partner's side, certificate, trial |
| SMS and other outside messages | operations-core | Queue, templates, delivery log | A provider |
| X-ray and scan pictures | clinical-core, `deploy/pacs` | Viewer link, optional local archive | The archive in use, the machines |
| Laboratory analysers | clinical-core | Inbox for results, checked by a person | The machines |
| Bedside monitors and other devices | operations-core | Register of devices, readings | The machines |
| Insurers | insurance-core | Cover, authorisations, claims and settlements | Each insurer's side, a trial |
| Other partners | integration-management-core | Register, mappings, message queue, HL7 sender | Partner keys, FHIR server |
| Mobile money | operations-core | The cashier records and checks the payment by hand | An automatic answer from the operator |

A new connection is off until its address and login are entered. Rules: [08-security-and-privacy.md](08-security-and-privacy.md).

## 11. Domain boundaries (target)

- clinical-core gets a small kernel package for shared helpers; its three package cycles are broken; dependency rules are checked in CI.
- Patient merge: each module registers what it holds for a patient, instead of the merge code knowing the tables of all of them.
- One shared library for cell placement, facility settings and time zone, in place of a copy in each service.

## Open decisions for the owner

- Approve an OpenAPI linter and a check for breaking changes as build tools.
- Delete the demo-only fake backend in the web app (`apps/web/lib/synthetic-preview`, about 8,000 lines).
- Which token issuer a real hospital uses in the long term.
- Multi-factor sign-in for privileged administrators.
