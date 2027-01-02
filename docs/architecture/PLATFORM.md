# The platform as it runs

Which programs run, who calls whom, and what is the same everywhere. For a developer or agent who is new here.
Checked against the code and the compose files on 24 December 2026.

- Where the code of one module is: [MODULE-MAP.md](MODULE-MAP.md).
- The rules and the target: [architecture specification](../spec/01-architecture.md). Step by step through real files: [learn the code](../handover/LEARN-THE-CODE.md).
- Nothing here is a clinical, legal or production approval.

"Synthetic" in names such as `deploy/synthetic` is an old name. Real installations use the same files.

## 1. In one minute

- One installation serves one hospital, on the hospital's own server, with docker compose.
- Staff and patients reach **one door**, `tls-edge`. Behind it are the web app, the sign-in and the services.
- The web app shows and asks. The **service** decides and saves. Each service has its own database.
- Services tell each other things by a direct question or by an **event** that waits in the sender's database until it is received.
- There are 20 Java services, 5 workers, the web app, the door, the token issuer and PostgreSQL. Six bigger programs are decided and not started (section 10).

## 2. All running programs

Taken from [compose.yaml](../../deploy/synthetic/compose.yaml) and its overlays (section 11). Arrows show who starts the call.

```mermaid
flowchart TB
  SB[Staff browser]
  SP[Staff phone app]
  PB[Patient browser or phone app]
  EDGE["tls-edge: the one public door, and the inner door between services"]
  WEB["web: pages, session, gates, phone gateway"]
  ISS["oidc-issuer: signs tokens"]
  SIGN["staff-signin: staff ID, password, PIN"]

  subgraph CARE[Care]
    CLIN["clinical-core"]
    PHAR["pharmacy-core"]
    SCHED["scheduling-core"]
    CONT["clinical-content-core"]
    PRIV["privacy-core"]
    REF["referrals-core"]
    SPEC["specialty-core"]
    NUT["nutrition-core"]
    PROG["programmes-core"]
    PORT["portal-core"]
  end
  subgraph RUN[Running the hospital]
    OPS["operations-core"]
    INS["insurance-core"]
    HR["hr-payroll-core"]
    ANA["analytics-core"]
    AUD["audit-core"]
  end
  subgraph PLAT[Platform]
    REL["reliability-core"]
    OFF["offline-sync-core"]
    INT["integration-management-core"]
    FLEET["cell-lifecycle-core"]
  end
  subgraph WORK["Workers: no pages, no address"]
    RX["m13-feed-relay"]
    KIT["m07-nutrition-delivery"]
    AR["audit-relay"]
    AF["analytics-feed"]
    GS["m33-grant-sync"]
  end
  PG[("PostgreSQL: one database per service, and one for identity")]
  FILES[("Folders of the server: documents, backups")]

  SB --> EDGE
  SP --> EDGE
  PB --> EDGE
  EDGE --> WEB
  EDGE --> ISS
  EDGE --> SIGN
  ISS --> SIGN
  WEB --> ISS
  WEB -->|"through tls-edge"| CARE
  WEB -->|"through tls-edge"| RUN
  WEB -->|"through tls-edge"| PLAT
  WEB -->|"sessions, jobs, rights"| PG

  CLIN --> OPS
  CLIN --> HR
  CLIN --> SCHED
  CLIN --> PRIV
  CLIN --> CONT
  CLIN --> PORT
  CLIN --> PROG
  PHAR --> CLIN
  PHAR --> OPS
  PHAR --> CONT
  OPS --> HR
  OPS --> SCHED
  OPS --> INS
  SCHED --> HR
  HR --> SCHED
  HR --> SIGN
  SIGN --> OPS
  INS --> OPS
  INS --> PROG
  REF --> OPS
  SPEC --> OPS
  PROG --> OPS
  PROG --> SCHED
  PORT --> PRIV
  PORT --> SCHED
  PORT --> OPS
  PORT --> CLIN
  REL --> OPS

  RX --> PHAR
  KIT --> NUT
  KIT --> PRIV
  AR --> AUD
  AR --> OPS
  AF --> ANA
  RX -.->|reads| PG
  KIT -.->|reads| PG
  AR -.->|reads| PG
  AF -.->|reads| PG
  GS -.->|"identity to operations"| PG
  OPS -.->|"reads work to charge"| PG

  CARE --> PG
  RUN --> PG
  PLAT --> PG
  SIGN --> PG
  OPS --> FILES
  REL --> FILES
```

How to read it:

- Every service also calls `oidc-issuer`, for the public key or for its own token. Those lines are left out.
- Calls between services go through `tls-edge` on the private network. The names and ports are in [edge-routes.mjs](../../deploy/synthetic/e2e/edge-routes.mjs). A few calls to `staff-signin` go straight to it.
- A line means the link is in the code and in the installation files. A link without its address and login stays off. [check-links.sh](../../deploy/synthetic/check-links.sh) says which important ones are missing.
- What each link carries: [hand-offs between services](../spec/01-architecture.md#6-hand-offs-between-services).

Start-up steps run once and end: `secrets-init`, `db-init`, `identity-init`, `staff-signin-init`, `audit-links-init` and the `...-authority` steps. `clinical-peer-tokens` and `m37-roster-token` keep running and renew tokens for calls between services.

## 3. The parts

| Part | What it does | Where |
|---|---|---|
| Door | Ends HTTPS. The published port answers for the web address only; service names work inside the private network only | [tls-edge.mjs](../../deploy/synthetic/e2e/tls-edge.mjs) |
| Web app | Next.js pages, session, and one gate for each service with a list of allowed addresses | [apps/web](../../apps/web), [interface rules](../spec/03-ui.md) |
| Staff phone app | Calls `/api/mobile/v1/<service>/...`; the web app swaps the phone's token for one of that service. Offline entries go to `/api/v1/offline` | [workforce-mobile](../../apps/workforce-mobile/README.md), [mobile-gateway.mjs](../../apps/web/lib/mobile-gateway.mjs) |
| Patient phone app | Calls `/api/v1/portal` through the door, without the web app | [patient-mobile](../../apps/patient-mobile/README.md) |
| Sign-in | `staff-signin` checks the person; `oidc-issuer` signs a token for 15 minutes; the web app swaps it for one token per service | [sign-in and rights](../handover/LEARN-THE-CODE.md#3-sign-in-and-rights) |
| Services | Spring Boot on Java 25. A few parts are not there yet | [services](../spec/01-architecture.md#2-services) |
| Databases | PostgreSQL 18.6, one database and one restricted login for each service | [data and integrity](../spec/01-architecture.md#3-data-and-integrity) |
| Database copy | Optional: two nodes and a witness; the address `postgres` always leads to the active node | [compose.ha.yaml](../../deploy/synthetic/compose.ha.yaml) |
| Files | One document store for all modules. The files lie in a folder that is chosen at installation; the database keeps only their description | [DocumentStore.java](../../services/operations-core/src/main/java/org/medicuria/operations/DocumentStore.java) |
| Program logs | Each program writes to its docker log, at most 5 files of 20 MB. This is not the log of who did what | `x-logs` in [compose.yaml](../../deploy/synthetic/compose.yaml) |
| Backup | A nightly encrypted set of databases, documents, keys and settings; single databases also from the Backups page | [operations](../spec/09-operations.md), [backup-nightly.sh](../../deploy/synthetic/backup-nightly.sh) |

## 4. One request, from screen to database

Example: a doctor orders a blood test.

```mermaid
sequenceDiagram
  participant S as Screen
  participant E as tls-edge
  participant W as Web gate
  participant I as oidc-issuer
  participant C as clinical-core
  participant D as Its database
  S->>E: Order, with a command number
  E->>W: /api/lab/proxy/orders
  W->>W: Session valid? Our own page? Address allowed?
  W->>I: Swap the session for a clinical token (kept for some minutes)
  I-->>W: Token
  W->>E: Same order, clinical token
  E->>C: /api/v1/clinical/lab/orders
  C->>C: Token, right, patient, rule
  C->>D: One transaction: order, audit line, event
  D-->>C: Saved, or nothing at all
  C-->>S: Answer, back the same way
```

If the reply is lost, the screen sends the same command number again and gets the first answer. No second order is made.
The files for each step: [one order through the code](../handover/LEARN-THE-CODE.md).

## 5. One event: a laboratory result reaches the doctor

```mermaid
sequenceDiagram
  participant L as Laboratory screen
  participant C as clinical-core
  participant D as Its database
  participant R as LabNotificationRelay
  participant O as operations-core (messages)
  participant S as Doctor's screen
  L->>C: Validate the last result of the order
  C->>D: One transaction: validation, audit line, event lab.notice.results_ready
  R->>D: Take the waiting event, with a lease
  R->>O: Message without patient name and without the value
  O->>O: Save the message once, however often it arrives
  O-->>R: Received
  R->>D: Mark as delivered
  S->>O: The open page asks again, every 30 seconds by default
  S->>C: Doctor opens the link and reads the result, with their own right
```

- Validation is written by [LabOrderService](../../services/clinical-core/src/main/java/org/medicuria/laboratory/LabOrderService.java) through [LabReadyNotices](../../services/clinical-core/src/main/java/org/medicuria/laboratory/LabReadyNotices.java). The relay is [LabNotificationRelay](../../services/clinical-core/src/main/java/org/medicuria/laboratory/LabNotificationRelay.java), a part of clinical-core and not a program of its own.
- The receiver is [NotificationDeliveryService](../../services/operations-core/src/main/java/org/medicuria/operations/NotificationDeliveryService.java).
- The result is in the doctor's lists as soon as it is validated. The message only calls attention to it.
- A critical value does not wait for validation: `lab.critical.created` is written when the value is entered.
- When the receiver cannot be reached, the event waits as long as needed. When it is **refused** again and again, it is set aside and shown under **Delivery failures**.

## 6. Outbox and relays

There is no message broker. The outbox is a table in the sender's database. Three kinds of program empty it:

| Kind | Examples | Notes |
|---|---|---|
| A relay inside the service | The `...Relay` classes of clinical-core, insurance-core, referrals-core, specialty-core and portal-core | With two copies of clinical-core, only one copy runs them ([BackgroundWorkGate](../../services/clinical-core/src/main/java/org/medicuria/events/BackgroundWorkGate.java)) |
| A worker of its own | `m13-feed-relay` (prescriptions), `m07-nutrition-delivery` (allergies, ward, diet) | Reads the clinical database with a narrow login |
| A copier for all | `audit-relay` (audit rows), `analytics-feed` (type and time of events) | Sources: [sources.json](../../services/audit-relay/config/sources.json), [feed-sources.json](../../services/analytics-feed/config/feed-sources.json) |

**An outbox row is not proof that somebody receives it.** Several outboxes are only counted for the figures, and the pharmacy's is read by nobody yet. The column "Events" of the [module map](MODULE-MAP.md) says which.
The shape of a clinical event: [clinical-outbox-envelope-v1.schema.json](../../contracts/events/clinical-outbox-envelope-v1.schema.json). The rules: [how events travel](../handover/LEARN-THE-CODE.md#6-how-events-travel-between-services).

## 7. The same everywhere

| Subject | How it works in every service | Read more |
|---|---|---|
| Rights | A job is a set of rights. The token carries them or the service looks them up. The service checks on every request. A menu protects nothing | [jobs and rights](../spec/07-jobs-and-rights.md) |
| Hospital isolation | The hospital comes from the token, never from the page. The service sets it for the transaction and PostgreSQL hides all other rows (forced row-level security) | [security](../spec/08-security-and-privacy.md) |
| Settings | One register describes every setting. The **value** lives in the service that uses it, with its history. The settings area shows them all | [configuration](../spec/04-configuration.md) |
| Audit | The audit line is saved in the same transaction as the change. `audit-relay` later copies it, in order, to `audit-core`, which links each record to the one before | [transactions, audit and outbox](../spec/01-architecture.md#4-transactions-audit-and-outbox) |
| Time zone | Times are stored and sent as UTC instants. The zone decides only which **day** it is. The hospital sets it in scheduling (`m02.facilityTimeZone`); most services that need it ask there and keep the answer for a minute; otherwise the installation's value applies, `Africa/Douala` by default | [FacilityZone](../../services/clinical-core/src/main/java/org/medicuria/facility/FacilityZone.java) |
| Retry | Each command has a number. The same number gives the first answer again | [API rules](../spec/02-api.md) |
| Gates | Some modules run only with their two installation values. Never invent one | [quality and release](../spec/06-quality-and-release.md) |

The same idea is still written several times: each service has its own small class for settings, time zone and the command number. When you change one, look at the others. One shared library is the target.

Two names for the same thing: clinical-core says `tenant_id` where most other services say `cell_id`. Both stand beside `facility_id`.

## 8. What starts in which order

On a first start, compose waits at each step until the one before is ready.

1. `secrets-init` makes the keys and logins.
2. `postgres` starts (with the overlay: witness, two nodes, then the router). `tls-edge` can start now too.
3. `db-init` makes databases and logins and applies the migrations. Then `staff-signin-init` and `identity-init` do the same for sign-in, jobs and rights.
4. `oidc-issuer` starts, and `staff-signin`.
5. The services start. Most ask the issuer for its key at start and **stop if they cannot verify it**; docker then starts them again until it works. clinical-core has the key in its settings and does not ask.
6. The web app and the workers start. `audit-links-init` first opens the read-only links for the log.

A **release** is different: services are swapped in groups, in the order written with its reasons in [deploy.sh](../../deploy/release/deploy.sh). For example billing and consent go before clinical-core, and the issuer goes after it. Use the script, never your own order. See [release README](../../deploy/release/README.md).

## 9. What still works when one program is down

Read from the code and the compose files. Not every line has been rehearsed.

| Down | Stops | Goes on |
|---|---|---|
| `tls-edge` | Everybody's access, and most calls between services | Saved data is safe; events wait |
| `web` | All web pages, and the staff phone app except its offline entries | The services, their relays, the patient phone app |
| `oidc-issuer` | New sign-ins at once; the work of signed-in people within about 10 to 15 minutes, when rights and token end | Work inside the services that needs no new token |
| `staff-signin` | New sign-ins, PIN steps and session renewal | Tokens already given, until they end |
| `postgres` | All saving and reading. With the overlay the second node takes over | Nothing that needs data |
| `clinical-core` | Patient record, triage, wards, laboratory, imaging, prescribing | Billing, stock, staff, appointments |
| `operations-core` | Cash desk, stock, theatre, blood bank, documents, messages, settings area | Care: a test is not held back because billing does not answer. Messages wait in the outbox |
| `pharmacy-core` or `m13-feed-relay` | Dispensing, or the arrival of new prescriptions | The doctor prescribes; prescriptions wait and arrive later |
| `clinical-content-core` | New medicine decisions that need the approved lists: they are refused, never guessed | The rest of the record |
| `scheduling-core` | Appointments | Other services keep the last time zone they read |
| `hr-payroll-core` | Staff pages, and steps that need proof of who is on shift | Care that does not ask for the roster |
| `privacy-core` | Releases to the patient portal and new kitchen deliveries, which need an answer on consent | Events wait. Whether care itself waits is a setting |
| `audit-relay` or `audit-core` | New lines on the activity log page | All work: the audit line is already saved in the service's own database and is copied later |
| `analytics-feed` or `analytics-core` | Fresh figures and statistical reports | All other work |
| `reliability-core` | Health and Backups pages | The nightly backup script, which runs outside it |
| Any other service | Its own pages | The rest |

A program that **stops** is started again by docker. One that runs but **no longer answers** is restarted by [restart-unhealthy.sh](../../deploy/synthetic/restart-unhealthy.sh), when that is installed. Internet down is another case: the hospital's network and server go on without it. Daily steps: [runbook](../deployment-manager/operations/RUNBOOK.md). What staff do meanwhile: [offline work](../workflows/22-offline-and-phones.md).

## 10. Six programs are decided, separate ones run today

| Decided program | Today |
|---|---|
| clinical | clinical-core, pharmacy-core, scheduling-core, clinical-content-core, privacy-core, referrals-core, specialty-core, nutrition-core, programmes-core |
| operations | operations-core, insurance-core, hr-payroll-core, analytics-core |
| identity | staff-signin, and the rights administration that is still in the web app |
| evidence | audit-core, audit-relay |
| portal | portal-core |
| platform | cell-lifecycle-core, reliability-core, offline-sync-core, integration-management-core |

**No merge has started.** Reasons and order: [the decision record](decisions/ADR-backend-shape-2026-12-13.md). What it means for you now:

- Since 2 January 2027 the aim is one software in two forms, chosen at installation: **Simple** (few programs, one database) and **Enterprise** (separate, as today). Not started: [the decision](decisions/ADR-simple-and-enterprise-2027-01-02.md).

- Do not add a service. Put new code in the module that owns the subject.
- Use another module only through its `api` package, its contract or an event. Never touch its tables. `python tools/check_module_boundaries.py` checks this; the list of old exceptions may only get shorter.
- No new business rule and no SQL in the web app.

## 11. The compose files

| File | Adds |
|---|---|
| [compose.yaml](../../deploy/synthetic/compose.yaml) | Database, services, workers, web app |
| [compose.e2e.yaml](../../deploy/synthetic/compose.e2e.yaml) | The door, the addresses between services, two relays |
| [compose.staff-signin.yaml](../../deploy/synthetic/compose.staff-signin.yaml), [compose.identity.yaml](../../deploy/synthetic/compose.identity.yaml) | Staff sign-in; jobs and rights |
| [compose.ha.yaml](../../deploy/synthetic/compose.ha.yaml), [compose.scale.yaml](../../deploy/synthetic/compose.scale.yaml) | Second database node; two copies of the web app and clinical-core |
| [compose.tz-m02.yaml](../../deploy/synthetic/compose.tz-m02.yaml) | More services read the hospital's time zone from scheduling |
| [compose.images.yaml](../../deploy/synthetic/compose.images.yaml), [compose.limits.yaml](../../deploy/synthetic/compose.limits.yaml) | Finished images from GitHub; memory limits |

Leaving out the sign-in or door file breaks sign-in and the links. Use the scripts of the [operations page](../spec/09-operations.md); they choose the files.

**A trap:** clinical-core has two start classes. Running installations use [SyntheticTestCompositionRoot](../../services/clinical-core/src/main/java/org/medicuria/testdeployment/SyntheticTestCompositionRoot.java), in spite of its name. A new address connected only in `ProductionCompositionRoot` answers 404.

## 12. Simple on purpose

These are choices, not gaps. Do not "improve" them without a measured need and the owner's yes.

| Not used | Instead |
|---|---|
| Kafka or another broker | Outbox tables and small relays |
| Redis | PostgreSQL, and short memory inside a program |
| Kubernetes | Docker compose on one server |
| Keycloak | Staff ID with password or PIN, and the platform's own issuer |
| A gateway product | `tls-edge`, one small Node program |
| Live push to the screen | Open lists ask again, every 30 seconds by default |
| Separate read databases, CQRS | Normal queries; only a few prepared lists |
| An ORM | Plain SQL and numbered migrations |
| One database for many hospitals | One installation for each hospital |

The list and its reasons: [stack](../spec/01-architecture.md#1-stack-fixed-by-the-owner). What is missing or unproven: [not built, not proven](../spec/12-not-built-not-proven.md).

---

*Medicuria is developed by Opes Health Systems. Lead developer: Jude Nshome, CEO. © 2026 Opes Health Systems.*
