# Specialty clinical packages

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. No contract file. Dialysis, eye and mental health packages wait for clinical approval. All modules: [module table](README.md).

## Purpose

Gives specialty clinics (maternity, paediatrics and others) their own workspaces, records and follow-up, using the shared orders of the other modules.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Specialist doctor.
- The department-head tick adds this module's approval powers for: Specialist doctor.
- Users named in the source architecture: Specialty clinician; specialty nurse.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Specialty service worklist | `/workforce/specialties/specialty-service-worklist` | Service, patients, visit type, due follow-up and responsible clinician | Open specialty episode |
| Specialty episode enrolment | `/workforce/specialties/specialty-episode-enrolment` | Specialty, referral, episode dates, team and approved pathway | Enrol patient |
| Specialty longitudinal overview | `/workforce/specialties/specialty-longitudinal-overview` | Episode, assessments, shared orders, outcomes and follow-up | Open specialty assessment |
| Specialty outcome and closure | `/workforce/specialties/specialty-outcome-and-closure` | Outcome measures, transfer, follow-up and closure reason | Close specialty episode |
| Obstetrics and gynecology assessment | `/workforce/specialties/obstetrics-and-gynecology-assessment` | pregnancy episode, dating source, obstetric history, antenatal observations and approved care pathway | Save specialty assessment |
| Obstetrics and gynecology treatment record | `/workforce/specialties/obstetrics-and-gynecology-treatment-record` | maternal and fetal observations, labour events or gynecologic procedure, team and timing | Submit reviewed specialty record |
| Obstetrics and gynecology follow-up | `/workforce/specialties/obstetrics-and-gynecology-follow-up` | postnatal or gynecologic outcomes, newborn link where applicable, follow-up and escalation | Record specialty follow-up |
| Pediatrics and neonatology assessment | `/workforce/specialties/pediatrics-and-neonatology-assessment` | guardian authority, birth history, age calculation, growth measurements and approved charts | Save specialty assessment |
| Pediatrics and neonatology treatment record | `/workforce/specialties/pediatrics-and-neonatology-treatment-record` | weight source and time, feeding, development, neonatal observations and shared treatment orders | Submit reviewed specialty record |
| Pediatrics and neonatology follow-up | `/workforce/specialties/pediatrics-and-neonatology-follow-up` | growth trend, immunization record sources, developmental follow-up and guardian instructions | Record specialty follow-up |
| Cardiology assessment | `/workforce/specialties/cardiology-assessment` | cardiac history, symptoms, observations, investigations and approved assessments | Save specialty assessment |
| Cardiology treatment record | `/workforce/specialties/cardiology-treatment-record` | ECG or study references, procedure details, shared orders and monitoring | Submit reviewed specialty record |
| Cardiology follow-up | `/workforce/specialties/cardiology-follow-up` | symptoms, outcomes, monitoring plan and follow-up | Record specialty follow-up |
| Dentistry assessment | `/workforce/specialties/dentistry-assessment` | tooth notation system, odontogram, history, findings and consent | Save specialty assessment |
| Dentistry treatment record | `/workforce/specialties/dentistry-treatment-record` | tooth or surface, procedure, materials, local anesthesia reference and team | Submit reviewed specialty record |
| Dentistry follow-up | `/workforce/specialties/dentistry-follow-up` | healing, complications, hygiene advice and recall | Record specialty follow-up |
| Dermatology assessment | `/workforce/specialties/dermatology-assessment` | lesion location, findings, image consent, history and diagnosis | Save specialty assessment |
| Dermatology treatment record | `/workforce/specialties/dermatology-treatment-record` | procedure, specimen link, shared orders and treatment record | Submit reviewed specialty record |
| Dermatology follow-up | `/workforce/specialties/dermatology-follow-up` | lesion changes, treatment response, images with consent and follow-up | Record specialty follow-up |
| Endocrinology and chronic disease assessment | `/workforce/specialties/endocrinology-and-chronic-disease-assessment` | condition, longitudinal markers, relevant observations and risk assessment | Save specialty assessment |
| Endocrinology and chronic disease treatment record | `/workforce/specialties/endocrinology-and-chronic-disease-treatment-record` | agreed goals, shared medication orders, education and monitoring | Submit reviewed specialty record |
| Endocrinology and chronic disease follow-up | `/workforce/specialties/endocrinology-and-chronic-disease-follow-up` | trends, adherence discussion, complications and follow-up | Record specialty follow-up |
| Oncology assessment | `/workforce/specialties/oncology-assessment` | diagnostic evidence, pathology, stage source, multidisciplinary decision and protocol | Save specialty assessment |
| Oncology treatment record | `/workforce/specialties/oncology-treatment-record` | approved regimen reference, cycle, prerequisites, independent checks and shared orders | Submit reviewed specialty record |
| Oncology follow-up | `/workforce/specialties/oncology-follow-up` | response criteria, toxicity assessment, supportive care and follow-up | Record specialty follow-up |
| Rehabilitation assessment | `/workforce/specialties/rehabilitation-assessment` | functional status, approved assessment scales, goals and precautions | Save specialty assessment |
| Rehabilitation treatment record | `/workforce/specialties/rehabilitation-treatment-record` | session plan, intervention, assistance, tolerance and therapist | Submit reviewed specialty record |
| Rehabilitation follow-up | `/workforce/specialties/rehabilitation-follow-up` | functional change, goals, aids, home plan and discharge readiness | Record specialty follow-up |

## Main workflows

- Life cycle: registered → assessed → treatment/follow-up → closed; specialty-specific protocols and records.
- Use specialty workspace to enrol, assess, document treatment and review; shared orders remain owned by prescribing, laboratory and imaging modules.
- In go-live scope (owner, 9 December). The eight packages in scope are obstetrics and gynaecology, paediatrics and neonatology, cardiology, dentistry, dermatology, endocrinology and chronic disease, oncology, and rehabilitation.
- Twelve further packages proposed in the specialty framework of 5 December are a backlog: they stay inactive until approved.
- Orders placed from a specialty screen stay owned by prescribing, laboratory and imaging.

## Settings

Made from the settings register on 23 December 2026 (2 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m17.packagesAndPathways` | Specialty packages, pathways and closure reasons | none (entered by the hospital) | Yes |
| `m17.specialty.restrictedPackages` | Specialties kept apart (confidential) | `PSYCHIATRY` | No |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: specialty-core. No contract file.
- Acceptance: 0 of 109 items in `registers/acceptance/modules/specialty-clinical-packages.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- No approved specialty clinical definitions, so the module stays off in production.
- No OpenAPI contract.

## Open decisions for the owner

- Which of the twelve proposed packages, if any, enter scope.

## Traceability

| Item | Values |
|---|---|
| Module ID | M17 |
| File stem | specialty-clinical-packages |
| Issue #71 gate | `MEDICURIA_M17_ENABLED` and `MEDICURIA_M17_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | none |
| Screens | M17-S01, M17-S02, M17-S03, M17-S04, M17-P01-S01, M17-P01-S02, M17-P01-S03, M17-P02-S01, M17-P02-S02, M17-P02-S03, M17-P03-S01, M17-P03-S02, M17-P03-S03, M17-P04-S01, M17-P04-S02, M17-P04-S03, M17-P05-S01, M17-P05-S02, M17-P05-S03, M17-P06-S01, M17-P06-S02, M17-P06-S03, M17-P07-S01, M17-P07-S02, M17-P07-S03, M17-P08-S01, M17-P08-S02, M17-P08-S03 |
| Requirement IDs (`registers/acceptance/specifications/specialty-clinical-packages.json`) | M17-SPEC-LIFECYCLE, M17-UX-PERSONAS, M17-UX-WORKFLOW, M17-S01-FIELDS, M17-S01-ACTION, M17-S02-FIELDS, M17-S02-ACTION, M17-S03-FIELDS, M17-S03-ACTION, M17-S04-FIELDS, M17-S04-ACTION, M17-UX01, M17-UX02, M17-UX03, M17-UX04, M17-UX05, M17-UX06, M17-UX07, M17-UX08, M17-UX09, M17-UX10, M17-P01-S01-FIELDS, M17-P01-S01-ACTION, M17-P01-S02-FIELDS, M17-P01-S02-ACTION, M17-P01-S03-FIELDS, M17-P01-S03-ACTION, M17-P02-S01-FIELDS, M17-P02-S01-ACTION, M17-P02-S02-FIELDS, M17-P02-S02-ACTION, M17-P02-S03-FIELDS, M17-P02-S03-ACTION, M17-P03-S01-FIELDS, M17-P03-S01-ACTION, M17-P03-S02-FIELDS, M17-P03-S02-ACTION, M17-P03-S03-FIELDS, M17-P03-S03-ACTION, M17-P04-S01-FIELDS, M17-P04-S01-ACTION, M17-P04-S02-FIELDS, M17-P04-S02-ACTION, M17-P04-S03-FIELDS, M17-P04-S03-ACTION, M17-P05-S01-FIELDS, M17-P05-S01-ACTION, M17-P05-S02-FIELDS, M17-P05-S02-ACTION, M17-P05-S03-FIELDS, M17-P05-S03-ACTION, M17-P06-S01-FIELDS, M17-P06-S01-ACTION, M17-P06-S02-FIELDS, M17-P06-S02-ACTION, M17-P06-S03-FIELDS, M17-P06-S03-ACTION, M17-P07-S01-FIELDS, M17-P07-S01-ACTION, M17-P07-S02-FIELDS, M17-P07-S02-ACTION, M17-P07-S03-FIELDS, M17-P07-S03-ACTION, M17-P08-S01-FIELDS, M17-P08-S01-ACTION, M17-P08-S02-FIELDS, M17-P08-S02-ACTION, M17-P08-S03-FIELDS, M17-P08-S03-ACTION |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/specialty-clinical-packages.json`) | M17-LIFECYCLE, M17-GATE-FUNCTIONAL, M17-GATE-API, M17-GATE-DATABASE, M17-GATE-WEB, M17-GATE-NATIVE, M17-GATE-SECURITY, M17-GATE-RELIABILITY, M17-GATE-INTEGRATION, M17-GATE-REPORTS, M17-GATE-OPERATIONS, M17-GATE-CLINICAL |
