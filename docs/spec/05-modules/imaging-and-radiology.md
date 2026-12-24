# Imaging and radiology

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/06-imaging.md). All modules: [module table](README.md).

## What it is for

Takes imaging orders straight from the doctor, schedules rooms, records the examination and the radiologist's report, and links to the image viewer.

## Who uses it

- Radiographers and radiologists. Doctors order and read. Reception sees arrivals.
- Jobs with its pages in their menu: Doctor, Nurse, Pharmacist, Radiographer, Radiologist, Receptionist, Specialist doctor, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The doctor orders and answers the safety questions. The order reaches imaging at once.
- An outpatient pays before check-in (`m12.workflow.paymentBeforeScan`, on). Emergency and admitted patients never wait.
- The patient is checked in, with or without a booking, and the scan is recorded.
- The radiologist writes and verifies the report. A second reader is off by default (`workflowRules.imaging.report_second_reader`).
- When the author of a draft report is away, a colleague who may verify closes the draft with a reason and writes the next version. Who wrote what never changes.
- A corrected name, birth date or sex is sent to the scanner's worklist again.
- The doctor who asked is told that the report is ready. A critical finding is followed by a timer until somebody confirms it.
- New orders for a patient who has died are refused.
- Printed here: radiology report.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Imaging requests | `/workforce/radiology/imaging-requests` | Patient, procedure, priority, screening and status | Open imaging request |
| Imaging request and screening | `/workforce/radiology/imaging-request-and-screening` | Procedure, indication, approved contraindication questions, contrast requirements | Submit imaging request |
| Imaging schedule | `/workforce/radiology/imaging-schedule` | Modality, room, slot, preparation and patient arrival | Book examination |
| Acquisition worklist | `/workforce/radiology/acquisition-worklist` | Verified patient, accession, procedure, modality and acquisition status | Confirm acquisition outcome |
| Study viewer launch | `/workforce/radiology/study-viewer-launch` | Accession, patient identifiers, series metadata, PACS availability | Open authorized PACS viewer |
| Radiology report editor | `/workforce/radiology/radiology-report-editor` | Findings, impression, comparison, author and report version | Submit report for verification |
| Radiology verification and amendment | `/workforce/radiology/radiology-verification-and-amendment` | Report, study references, reviewer, signature and amendment reason | Verify report |

Other pages in the menus: Arrival queue, Scanning queue, Reporting queue, Schedule, Patients, Studies and images, Repeat and reject, Registers, Reports, Rooms and machines, Maintenance and QC, Contrast and consumables, Radiation dose log, Staff dose badges, Request queue, Screening review, Verification queue, Critical findings, Approvals, Results to release, Payment and cover, Tariffs, Audit trail, Settings, Imaging settings.

## Settings

22 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m12.acquisition.machineRequired` | The machine used must be named when a scan is recorded | off | on a page |
| `m12.config.CRITICAL_FINDING_DEFINITION` | Critical finding definitions | none (the hospital enters it) | on a page |
| `m12.config.REPORT_TEMPLATE` | Radiology report templates | none (the hospital enters it) | on a page |
| `m12.config.SCHEDULING_RESOURCE` | Imaging rooms and devices | none (the hospital enters it) | on a page |
| `m12.config.SCREENING_PROTOCOL` | Imaging screening questions | none (the hospital enters it) | on a page |
| `m12.display.dateLocale` | Date format of imaging screens (empty follows the user's language) | empty | on a page |
| `m12.pacs.dicomwebUrl` | DICOMweb address | none (the hospital enters it) | on a page |
| `m12.pacs.launchSeconds` | Launch token (seconds) | `120` | on a page |
| `m12.pacs.patientIdIssuer` | Issuer of patient numbers | none (the hospital enters it) | on a page |
| `m12.pacs.sessionSeconds` | Viewer session (seconds) | `900` | on a page |
| `m12.pacs.viewerUrl` | Viewer address | none (the hospital enters it) | on a page |
| `m12.pacs.worklistStationAeTitles` | Scanner AE title for each booked station | none (the hospital enters it) | on a page |
| `m12.pacs.worklistUrl` | Worklist service address | none (the hospital enters it) | on a page |
| `m12.pacs.worklistZone` | Time zone of the scanners | none (the hospital enters it) | on a page |
| `m12.workflow.arrivalQuestionsRequired` | No scan before the safety questions are asked at arrival | off | on a page |
| `m12.workflow.onlyOrderingDoctorAcknowledges` | Only the ordering doctor may acknowledge | off | on a page |
| `m12.workflow.paymentBeforeScan` | Payment before the scan (never for emergencies) | on | on a page |
| `m12.workflow.riskyScreeningSecondPerson` | A risky screening is reviewed by someone other than the requester | off | on a page |
| `m12.workflow.scanAfterArrival` | The scanning queue lists a patient only after check-in | on | on a page |
| `m12.workflow.sonographerPreliminaryReports` | Sonographer writes preliminary echography reports | on | on a page |
| `orderFlow.imagingWalkIn` | Imaging without an appointment | on | on a page |
| `workflowRules.imaging.report_second_reader` | A second reader must verify an imaging report | off | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 1 file, 47 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of clinical-core, schema `public`): `imaging_*`.
- Sends: `imaging.critical_finding`, `imaging.critical_finding_escalated`, `imaging.report_verified`, `imaging.report_amended` to M37.
- Receives: payment state asked from M19.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Orders come from the consultation (M05), triage (M03) and the ward.
- Billing (M19) says whether the scan is paid. Messages go through notifications (M37).
- The image viewer opens with a short-lived link.
- Leads this path across modules: imaging.

## Not built or not proven

- No picture archive is connected. A failing viewer never means the study is missing.
- The hospital must enter its rooms, safety questions and report templates.
- The contract lists all operations but describes no answers.
- None of the 49 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M12 |
| File stem | imaging-and-radiology |
| Issue #71 gate | `MEDICURIA_M12_ENABLED` and `MEDICURIA_M12_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m12-imaging-v1.json` |
| Screens | M12-S01, M12-S02, M12-S03, M12-S04, M12-S05, M12-S06, M12-S07 |
| Requirement IDs (`registers/acceptance/specifications/imaging-and-radiology.json`) | M12-SPEC-LIFECYCLE, M12-UX-PERSONAS, M12-UX-WORKFLOW, M12-S01-FIELDS, M12-S01-ACTION, M12-S02-FIELDS, M12-S02-ACTION, M12-S03-FIELDS, M12-S03-ACTION, M12-S04-FIELDS, M12-S04-ACTION, M12-S05-FIELDS, M12-S05-ACTION, M12-S06-FIELDS, M12-S06-ACTION, M12-S07-FIELDS, M12-S07-ACTION, M12-FLOW-W04, M12-PRINT-P05, M12-UX01, M12-UX02, M12-UX03, M12-UX04, M12-UX05, M12-UX06, M12-UX07, M12-UX08, M12-UX09, M12-UX10, M12-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W04, PLATFORM-P05 |
| Other acceptance items (`registers/acceptance/modules/imaging-and-radiology.json`) | M12-LIFECYCLE, M12-GATE-FUNCTIONAL, M12-GATE-API, M12-GATE-DATABASE, M12-GATE-WEB, M12-GATE-NATIVE, M12-GATE-SECURITY, M12-GATE-RELIABILITY, M12-GATE-INTEGRATION, M12-GATE-REPORTS, M12-GATE-OPERATIONS, M12-GATE-CLINICAL |
