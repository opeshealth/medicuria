# Modules

One file per module of `registers/canonical-modules.json`, plus integrated health programmes. Each file says what the module is for, who uses it, its screens, workflows, settings, honest current state, gaps and open decisions, and ends with a traceability table of register IDs.

State scale (13 December 2026, `main` 7a4c9c82a):

- **Built:** a signed-in browser, API and PostgreSQL proof exists. Only the first workflow (triage, doctor's queue, consultation) has one.
- **Partly built:** backend, migrations and screens exist, but no executed end-to-end proof.
- **Gated by Issue #71:** dark in production unless enabled with an authorisation reference; on in the demo.

No module is at zero. No module is engineering-accepted; every acceptance item is still unverified.

| Module | File | State |
|---|---|---|
| Patient registration | [patient-registration.md](patient-registration.md) | Partly built |
| Appointments and scheduling | [appointments-and-scheduling.md](appointments-and-scheduling.md) | Partly built |
| Triage and emergency intake | [triage-and-emergency-intake.md](triage-and-emergency-intake.md) | Built (first workflow proven) |
| Encounters, admission and beds | [encounters-admission-and-beds.md](encounters-admission-and-beds.md) | Partly built |
| Clinical notes and diagnoses | [clinical-notes-and-diagnoses.md](clinical-notes-and-diagnoses.md) | Partly built |
| Observations and vitals | [observations-and-vitals.md](observations-and-vitals.md) | Partly built |
| Allergies | [allergies.md](allergies.md) | Gated by Issue #71 |
| Medication prescribing | [medication-prescribing.md](medication-prescribing.md) | Gated by Issue #71 |
| Medication administration | [medication-administration.md](medication-administration.md) | Gated by Issue #71 |
| Nursing care | [nursing-care.md](nursing-care.md) | Gated by Issue #71 |
| Laboratory | [laboratory.md](laboratory.md) | Gated by Issue #71 |
| Imaging and radiology | [imaging-and-radiology.md](imaging-and-radiology.md) | Gated by Issue #71 |
| Pharmacy dispensing | [pharmacy-dispensing.md](pharmacy-dispensing.md) | Gated by Issue #71 |
| Surgery and theatre | [surgery-and-theatre.md](surgery-and-theatre.md) | Gated by Issue #71 |
| Blood bank | [blood-bank.md](blood-bank.md) | Gated by Issue #71; switched on by the owner on 11 December |
| Referrals and transitions | [referrals-and-transitions.md](referrals-and-transitions.md) | Partly built |
| Specialty clinical packages | [specialty-clinical-packages.md](specialty-clinical-packages.md) | Gated by Issue #71 |
| Patient portal | [patient-portal.md](patient-portal.md) | Gated by Issue #71; switched on by the owner on 11 December |
| Billing and cashier | [billing-and-cashier.md](billing-and-cashier.md) | Gated by Issue #71; switched on by the owner on 11 December |
| Insurance and claims | [insurance-and-claims.md](insurance-and-claims.md) | Gated by Issue #71 |
| Procurement and suppliers | [procurement-and-suppliers.md](procurement-and-suppliers.md) | Partly built |
| Stores | [stores.md](stores.md) | Partly built |
| Assets and maintenance | [assets-and-maintenance.md](assets-and-maintenance.md) | Partly built |
| Human resources and payroll | [human-resources-and-payroll.md](human-resources-and-payroll.md) | Partly built |
| Transport and ambulances | [transport-and-ambulances.md](transport-and-ambulances.md) | Partly built |
| Catering and diets | [catering-and-diets.md](catering-and-diets.md) | Partly built |
| Mortuary | [mortuary.md](mortuary.md) | Partly built |
| Operations and analytics | [operations-and-analytics.md](operations-and-analytics.md) | Partly built |
| Facility configuration | [facility-configuration.md](facility-configuration.md) | Partly built |
| Terminology and clinical content | [terminology-and-clinical-content.md](terminology-and-clinical-content.md) | Partly built |
| Forms and documents | [forms-and-documents.md](forms-and-documents.md) | Partly built |
| Consent and privacy | [consent-and-privacy.md](consent-and-privacy.md) | Partly built |
| Identity and access | [identity-and-access.md](identity-and-access.md) | Partly built |
| Audit and provenance | [audit-and-provenance.md](audit-and-provenance.md) | Partly built |
| Interoperability | [interoperability.md](interoperability.md) | Partly built |
| Devices and gateways | [devices-and-gateways.md](devices-and-gateways.md) | Gated by Issue #71; switched on by the owner on 11 December |
| Notifications | [notifications.md](notifications.md) | Partly built |
| Offline synchronization | [offline-synchronization.md](offline-synchronization.md) | Partly built |
| Tenant and cell fleet | [tenant-and-cell-fleet.md](tenant-and-cell-fleet.md) | Partly built |
| Reliability and recovery | [reliability-and-recovery.md](reliability-and-recovery.md) | Partly built |
| Integrated health programmes (addition) | [health-programmes.md](health-programmes.md) | Partly built |

## Platform-wide items

These items of `registers/acceptance/specifications/platform.json` belong to no single module. They are met through the top-level files named here. Platform items that do belong to a module are listed in that module's traceability table.

| Item | Subject | Where it is met |
|---|---|---|
| PLATFORM-T02 | Retry after a lost reply | 02-api (retries), 06 (done means tested) |
| PLATFORM-T03 | Same retry key, different request | 02-api (retries) |
| PLATFORM-T04 | Forged tenant or routing identifier | 01-architecture (isolation) |
| PLATFORM-T06 | Failure between state and outbox | 01-architecture (outbox) |
| PLATFORM-T07 | Event delivery outage and restart | 01-architecture (events). Re-scoped: no Kafka or CDC; applies to the PostgreSQL outbox relays |
| PLATFORM-T08 | Duplicate or out-of-order events | 01-architecture (events) |
| PLATFORM-T09 | Projection replay | 01-architecture (read models) |
| PLATFORM-T10 | Cache lost at peak | 01-architecture. Re-scoped: no Redis in the stack; applies to any in-memory cache |
| PLATFORM-T13 | Read after a successful write | 02-api (versions) |
| PLATFORM-T19 | 72-hour soak and surge | 06-quality-and-release |
| PLATFORM-T20 | API and FHIR validation | 02-api |
| PLATFORM-UX01 | Screen scope | 03-ui, 06 |
| PLATFORM-UX02 | Contracts behind each screen | 02-api, 03-ui |
| PLATFORM-UX03 | Visual check | 03-ui |
| PLATFORM-UX04 | Responsive check | 03-ui |
| PLATFORM-UX05 | Accessibility check | 03-ui |
| PLATFORM-UX06 | English and French | 03-ui |
| PLATFORM-UX07 | Workflow paths (cancel, retry, offline) | 03-ui, 06 |
| PLATFORM-UX08 | Security on screens | 01-architecture, 03-ui |
| PLATFORM-UX09 | Clinical safety review | 06-quality-and-release |
| PLATFORM-UX10 | Real API, performance, recovery | 06-quality-and-release |
| PLATFORM-H09 | Alert overload or hidden pending action | 03-ui (one critical alert, explicit pending states) |
