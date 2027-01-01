# Specialty clinical packages

**Stage: 2 Built.** A specialist can enrol a patient in one of eight clinics, record the assessment, the treatment and the planned visits, and close or transfer the episode, once the hospital has switched on that clinic and a care pathway.
**Next step to the following stage:** switch on one clinic with its pathway and closing reasons on the demo, and follow one invented patient from enrolment to closing, with one session on the bill.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no. A specialist uses the ordinary consultation until then.

Runs only when its two installation values are set (see [quality and release](../06-quality-and-release.md)). All modules: [module table](README.md).

## What it is for

Gives specialty clinics their own workspaces, records and follow-up, using the shared orders of the other modules.

## Who uses it

- Doctors and specialist doctors.
- Jobs with its pages in their menu: Doctor, Specialist doctor.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Eight clinics are in the program, and none is on at the start: obstetrics and gynaecology, paediatrics and neonatology, cardiology, dentistry, dermatology, endocrinology and chronic disease, oncology, and rehabilitation.
- An administrator switches on the clinic, a care pathway and the closing reasons. Without them nobody can be enrolled.
- The specialist enrols the patient, assesses, plans sessions and reviews.
- Tests, scans and medicines are ordered in the normal modules. They are never copied here.
- A session is planned, started or cancelled. A finished session is sent to billing once. Payment before a session is off by default (`specialty_sessions_wait_for_payment`).
- A restricted specialty needs its own right. By default this is psychiatry (`m17.specialty.restrictedPackages`).
- Printed here: the register of a clinic and the record of an episode.
- The record of an episode shows the earlier assessments, treatments and visits. A planned visit is marked done or missed before the episode is closed or transferred, with a closing reason from the hospital's list.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Specialty service worklist | `/workforce/specialties/specialty-service-worklist` | Service, patients, visit type, due follow-up and responsible clinician | Open specialty episode |
| Specialty episode enrolment | `/workforce/specialties/specialty-episode-enrolment` | Specialty, referral, episode dates, team and approved pathway | Enrol patient |
| Specialty longitudinal overview | `/workforce/specialties/specialty-longitudinal-overview` | Episode, assessments, shared orders, outcomes and follow-up | Open specialty assessment |
| Specialty outcome and closure | `/workforce/specialties/specialty-outcome-and-closure` | Outcome measures, transfer, follow-up and closure reason | Close specialty episode |

Each clinic has three pages: assessment (`-assessment`), treatment record (`-treatment-record`) and follow-up (`-follow-up`). Example: `/workforce/specialties/cardiology-assessment`.

| Clinic | Address begins with |
|---|---|
| Obstetrics and gynaecology | `/workforce/specialties/obstetrics-and-gynecology` |
| Paediatrics and neonatology | `/workforce/specialties/pediatrics-and-neonatology` |
| Cardiology | `/workforce/specialties/cardiology` |
| Dentistry | `/workforce/specialties/dentistry` |
| Dermatology | `/workforce/specialties/dermatology` |
| Endocrinology and chronic disease | `/workforce/specialties/endocrinology-and-chronic-disease` |
| Oncology | `/workforce/specialties/oncology` |
| Rehabilitation | `/workforce/specialties/rehabilitation` |

The registers of the eight clinics are under `/workforce/support-clinics`.

## Settings

3 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m17.packagesAndPathways` | Specialty packages, pathways and closure reasons | none (the hospital enters it) | on a page |
| `m17.specialty.onePersonSwitchesOn` | One person may propose and switch on a specialty programme | on | on a page |
| `m17.specialty.restrictedPackages` | Specialties kept apart (confidential) | `PSYCHIATRY` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: specialty-core. Contract: 2 files, 8 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (20, in the database of specialty-core, schema `medicuria_specialty`): every table.
- Sends: `m17.session.recorded` to M19; notices to M37.
- Receives: payment state asked from M19.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Orders belong to prescribing (M08), laboratory (M11) and imaging (M12).
- Sessions are charged by billing (M19).

## Done when

- [ ] An administrator switches on one clinic, its care pathway and its closing reasons, without help.
- [ ] The specialist enrols a patient, records the assessment and plans the next visit. All of it is there after the page is opened again.
- [ ] A test and a medicine ordered during the visit reach the laboratory and the pharmacy.
- [ ] A finished session is on the patient's bill once, also when the button was pressed twice.
- [ ] An episode with a planned visit still open cannot be closed. With the visit marked and a reason chosen, it can.
- [ ] The record of the episode is printed with the right hospital, patient and clinic.
- [ ] A person without the right for a confidential clinic does not see its patients, and a receptionist who opens an episode is refused.
- [ ] The same work is done once in French.

## Not built or not proven

- No clinical definition of the eight clinics is clinically approved.
- Twelve more packages (for example dialysis, eye and mental health) are proposals. They are not active.
- Only planned sessions and a part of the configuration have a contract. The rest of the service has none.
- The path from enrolment to the bill is not proven in one go on the demo.
- Working offline is not proven.
- Automatic tests on GitHub use fictional data; they are not hospital approval.

## In the code

| Item | Values |
|---|---|
| Module ID | M17 |
| File stem | specialty-clinical-packages |
| Installation values | `MEDICURIA_M17_ENABLED` and `MEDICURIA_M17_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-specialty-configuration-v1.json` (reading the configuration, the one-person setting, the confidential clinics, a closing reason), `medicuria-specialty-planned-sessions-v1.json` (planned sessions only) |

- 28 December 2026 (written, not checked): the episode's actions (record assessment, schedule follow-up, record link, close or cancel) are head buttons that open their form in front; a lost answer keeps its retry in the open form.
