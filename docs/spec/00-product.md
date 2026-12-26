# Product

## What Medicuria is

An integrated hospital information system (electronic medical record and hospital management) for on-premises hospitals in Africa, in English and French. It has:

- a web workstation for staff;
- one staff phone app for every job, and a patient phone app;
- backend services, each with its own database;
- an installer (deployment manager) that sets up a hospital.

Medicuria is part of the wider OPES digital-health work: OHN (the national health network) issues patient Health IDs and receives programme reports, and OPES Triage informed the triage workflow. Background is in `docs/knowledge/`.

## For whom

- **First hospital:** Padre Pio Hospital, Douala, Cameroon. Its name, address, seal and every other hospital value are settings, never written in code.
- **One hospital, one installation**, on the hospital's own server. It is not one shared online service. The same product will be installed in more than 100 institutions. Each installation is configured at installation time and can be changed later by its administrators. Anything that differs between hospitals is a setting (see [04-configuration.md](04-configuration.md)).
- **Users:** hospital staff, each in a job (doctor, nurse, triage nurse, pharmacist, cashier, receptionist and others; see [jobs and rights](07-jobs-and-rights.md)), and patients through the portal.

## Product decisions by the owner

These override older documents.

| Decision | Date |
|---|---|
| Build for production readiness, not for show; the hospital first pilots for one month on demo data to find which settings it needs | 3 and 5 December |
| Offline or hybrid working is the target; an online installation is for demonstration. Blood bank and specialty clinics work offline or hybrid too | 9 December |
| Shortest real path by default (Cameroon practice): the doctor prescribes and the pharmacy sees it; laboratory and imaging orders reach their queues directly. Extra approvals are settings a hospital switches on | 10 December |
| Automatic patient-safety checks (allergy, interaction, dose) stay on by default; the owner is told before any check that protects patients is removed | 10 December |
| 39 job roles plus an assignment replace the 191 demo accounts (37 are installed, see [jobs and rights](07-jobs-and-rights.md)); one merged home per job; nobody sees what they may not access | 10 December |
| Emergency (break-glass) access must exist before go-live | 9 December |
| Advanced audit log | 10 December |
| The Hospital director approves a statistics report before it leaves the hospital | 10 December |
| The hospital uploads its own seal (Padre Pio has a blue and a white variant) | 9 December |
| Staff sign in with the existing staff ID plus password or PIN; no Keycloak unless the owner asks | 12 December |
| Java 25 and Spring Boot with PostgreSQL 18.6; API first with OpenAPI 3.1; outbox, not Kafka | 12 December |
| Everything that differs between hospitals is a setting with an installation default, including every blocker and two-person check; database checks read the setting stamped on the row | 12 and 13 December |
| Hospital time zone is a setting; default Africa/Douala | 12 December |
| Patient Health IDs come from OHN; Medicuria links them and never invents one | 3 December |
| Patient sex is male or female only. Empty only when not yet recorded in emergency or mass-casualty registration, shown as "Not recorded", never an option | 13 December |
| Check-in by QR code with no patient account | 12 December |
| Hospital reference data (drug lists, stock lists) is never deleted by an agent; removal is a status change by an administrator | 6 December |
| Nothing that exists today (screen, form, report, printout, workflow) may disappear in a merge or cleanup | 10 December |
| Issue #71 gates stay. Only the owner decides which gated modules run | 11 and 19 December |
| Six backend programs are the target, each made of clear modules | 13 December |
| The drawings are the screens: a screen follows its drawing exactly, and nothing undrawn is added | 13 December |
| Images and attachments are kept on the hospital's own drive or backup server | 19 December |
| The IT administrator prepares a staff account, Human Resources approve it. The approver is a setting | 22 December |
| The doctor has the final say: no second person and no missing consent stops a doctor, unless the hospital switches that on | 22 December |
| Outpatients pay before laboratory, imaging and medicines. Emergency and admitted patients are treated first | 23 December |
| Addresses of pages hold no long numbers; printed documents carry icons | 23 December |
| Every patient has a hospital patient number such as SPH-0000123. The letters are a setting | 23 December |
| The hospital director may read every register and list, and decides what staff ask of Human Resources, never on their own request ([jobs and rights](07-jobs-and-rights.md)) | 24 December |
| One press: a button opens the filled-in form of that patient, and one press saves ([user interface](03-ui.md)). Being built | 24 December |
| The hospital director decides refunds, discounts, credit and exemptions, never on their own request. The administrator can switch this off | 24 December |

## Scope for go-live

| Deliverable | Where specified |
|---|---|
| All 40 modules and all 273 screens of the registers (counted in the two files named here) | [05-modules/](05-modules/README.md), `registers/canonical-modules.json`, `registers/canonical-screens.json` |
| First: one complete tested workflow, triage, doctor's queue, consultation | [triage and emergency intake](05-modules/triage-and-emergency-intake.md) |
| Check-in by QR code, no account | [patient registration](05-modules/patient-registration.md) |
| Doctor's orders arrive directly in the laboratory, imaging and pharmacy queues | the laboratory, imaging and prescribing module files |
| Job roles with assignment, one merged dashboard per job | `docs/specs/SPEC-job-roles.md`, [identity and access](05-modules/identity-and-access.md) |
| Emergency access | `docs/specs/SPEC-emergency-access.md` |
| Advanced audit log | `docs/specs/SPEC-advanced-audit-log.md` |
| Offline or hybrid working, including blood bank and specialty clinics | [offline synchronization](05-modules/offline-synchronization.md), [01-architecture.md](01-architecture.md) |
| Integrated health programmes (58 facility pages, an addition to the modules) | [health-programmes.md](05-modules/health-programmes.md) |
| Hospital seal upload | [facility configuration](05-modules/facility-configuration.md) |
| Installation profile: every hospital configured at installation | [04-configuration.md](04-configuration.md) |

Delivery order: one workflow at a time, each with contract, handler, screen and executed proof (see [06-quality-and-release.md](06-quality-and-release.md)).

## Out of scope

- Keycloak or another external identity provider (can be added later because the app speaks standard OIDC).
- Kafka, Debezium, Redis, Kong, Kubernetes-first operation, service splits or CQRS without a measured need.
- Autonomous AI clinical decisions.
- The OHN network pages and the OHN receiving side: a separate product and repository.
- Importing the 200 GB legacy hospital history (later, optional).
- The twelve proposed specialty packages beyond the eight in scope, until approved.
- Importing staff and jobs from an HR file; automatic assignment from the duty roster; per-patient restricted-record flags (deferred in the job-roles specification).

What is not built or not proven yet: [12-not-built-not-proven.md](12-not-built-not-proven.md).

## Workload assumptions still to confirm

From architecture v2.1 §2. They size the system; none is confirmed.

- Encounters per month (architecture assumes 1,000,000 platform-wide): per hospital or network-wide?
- Daytime and shift-change peaks: hourly traffic, concurrent staff and devices.
- Local hardware, power, network and support at each site.
- Clinical terminology, forms and document language needs in English and French.
- FHIR version per partner.
- Residency, retention and isolation per institution.
- Named clinical safety lead and medication-content owner per hospital.

## Open decisions for the owner

1. Engineering decisions of the backend plan: an OpenAPI linter and a check for breaking changes (D3), one error format (D4), removing the demonstration-only backend from the web app (D5). See [02-api.md](02-api.md) and [01-architecture.md](01-architecture.md).
2. Multi-factor sign-in for privileged administrators: required, optional setting, or not used.
3. Dark theme: stays preview-only until reviewed; confirm whether it is wanted at all.
4. Clinical starting templates (dose policy, rule packages, critical limits, blood compatibility): may the installer offer them as "not approved" templates for the hospital to approve, or must each hospital start empty? See [04-configuration.md](04-configuration.md).
5. The module-level open decisions listed in each file of [05-modules/](05-modules/README.md).
