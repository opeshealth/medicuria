# Specialty clinical packages

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. All modules: [module table](README.md).

## What it is for

Gives specialty clinics their own workspaces, records and follow-up, using the shared orders of the other modules.

## Who uses it

- Doctors and specialist doctors.
- Jobs with its pages in their menu: Doctor, Specialist doctor.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Eight clinics are installed: obstetrics and gynaecology, paediatrics and neonatology, cardiology, dentistry, dermatology, endocrinology and chronic disease, oncology, and rehabilitation.
- The specialist enrols the patient, assesses, plans sessions and reviews.
- Tests, scans and medicines are ordered in the normal modules. They are never copied here.
- A session is planned, started or cancelled. A finished session is sent to billing once. Payment before a session is off by default (`specialty_sessions_wait_for_payment`).
- A restricted specialty needs its own right. By default this is psychiatry (`m17.specialty.restrictedPackages`).
- The record of an episode shows the earlier assessments, treatments and visits. A planned visit is marked done or missed before the episode is closed or transferred, with a closing reason from the hospital's list.

## Screens

Main pages:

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

Other pages in the menus: Obstetrics and gynaecology, Paediatrics and neonatology, Cardiology, Dentistry, Dermatology, Chronic disease and endocrinology, Oncology, Rehabilitation.

## Settings

2 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m17.packagesAndPathways` | Specialty packages, pathways and closure reasons | none (the hospital enters it) | on a page |
| `m17.specialty.restrictedPackages` | Specialties kept apart (confidential) | `PSYCHIATRY` | at installation |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: specialty-core. Contract: 1 file, 4 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (20, in the database of specialty-core, schema `medicuria_specialty`): every table.
- Sends: `m17.session.recorded` to M19; notices to M37.
- Receives: payment state asked from M19.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Orders belong to prescribing (M08), laboratory (M11) and imaging (M12).
- Sessions are charged by billing (M19).

## Not built or not proven

- No clinical definition of the eight clinics is clinically approved.
- Twelve more packages (for example dialysis, eye and mental health) are proposals. They are not active.
- Only planned sessions have a contract. The rest of the service has none.
- Working offline is not proven.
- None of the 109 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M17 |
| File stem | specialty-clinical-packages |
| Issue #71 gate | `MEDICURIA_M17_ENABLED` and `MEDICURIA_M17_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-specialty-configuration-v1.json` (configuration read and the one-person setting), `medicuria-specialty-planned-sessions-v1.json` (planned sessions only) |
| Screens | M17-S01, M17-S02, M17-S03, M17-S04, M17-P01-S01, M17-P01-S02, M17-P01-S03, M17-P02-S01, M17-P02-S02, M17-P02-S03, M17-P03-S01, M17-P03-S02, M17-P03-S03, M17-P04-S01, M17-P04-S02, M17-P04-S03, M17-P05-S01, M17-P05-S02, M17-P05-S03, M17-P06-S01, M17-P06-S02, M17-P06-S03, M17-P07-S01, M17-P07-S02, M17-P07-S03, M17-P08-S01, M17-P08-S02, M17-P08-S03 |
| Requirement IDs (`registers/acceptance/specifications/specialty-clinical-packages.json`) | M17-SPEC-LIFECYCLE, M17-UX-PERSONAS, M17-UX-WORKFLOW, M17-S01-FIELDS, M17-S01-ACTION, M17-S02-FIELDS, M17-S02-ACTION, M17-S03-FIELDS, M17-S03-ACTION, M17-S04-FIELDS, M17-S04-ACTION, M17-UX01, M17-UX02, M17-UX03, M17-UX04, M17-UX05, M17-UX06, M17-UX07, M17-UX08, M17-UX09, M17-UX10, M17-P01-S01-FIELDS, M17-P01-S01-ACTION, M17-P01-S02-FIELDS, M17-P01-S02-ACTION, M17-P01-S03-FIELDS, M17-P01-S03-ACTION, M17-P02-S01-FIELDS, M17-P02-S01-ACTION, M17-P02-S02-FIELDS, M17-P02-S02-ACTION, M17-P02-S03-FIELDS, M17-P02-S03-ACTION, M17-P03-S01-FIELDS, M17-P03-S01-ACTION, M17-P03-S02-FIELDS, M17-P03-S02-ACTION, M17-P03-S03-FIELDS, M17-P03-S03-ACTION, M17-P04-S01-FIELDS, M17-P04-S01-ACTION, M17-P04-S02-FIELDS, M17-P04-S02-ACTION, M17-P04-S03-FIELDS, M17-P04-S03-ACTION, M17-P05-S01-FIELDS, M17-P05-S01-ACTION, M17-P05-S02-FIELDS, M17-P05-S02-ACTION, M17-P05-S03-FIELDS, M17-P05-S03-ACTION, M17-P06-S01-FIELDS, M17-P06-S01-ACTION, M17-P06-S02-FIELDS, M17-P06-S02-ACTION, M17-P06-S03-FIELDS, M17-P06-S03-ACTION, M17-P07-S01-FIELDS, M17-P07-S01-ACTION, M17-P07-S02-FIELDS, M17-P07-S02-ACTION, M17-P07-S03-FIELDS, M17-P07-S03-ACTION, M17-P08-S01-FIELDS, M17-P08-S01-ACTION, M17-P08-S02-FIELDS, M17-P08-S02-ACTION, M17-P08-S03-FIELDS, M17-P08-S03-ACTION |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/specialty-clinical-packages.json`) | M17-LIFECYCLE, M17-GATE-FUNCTIONAL, M17-GATE-API, M17-GATE-DATABASE, M17-GATE-WEB, M17-GATE-NATIVE, M17-GATE-SECURITY, M17-GATE-RELIABILITY, M17-GATE-INTEGRATION, M17-GATE-REPORTS, M17-GATE-OPERATIONS, M17-GATE-CLINICAL |
