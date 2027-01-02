# Imaging and radiology

**Stage: 3 Checked.** Imaging staff can take a doctor's request with its safety answers, check the patient in, record the scan, and write, verify and print the report that the doctor receives. The pictures stay on the machine: no picture archive is connected.
**Next step to the following stage:** the head of imaging enters the rooms, examinations, safety questions and report templates, then a radiographer and a radiologist take one real request to a printed report without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

Runs only when its two installation values are set (see [quality and release](../06-quality-and-release.md)). Step by step: [workflow page](../../workflows/06-imaging.md). All modules: [module table](README.md).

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
- A scan without a report is told to the doctor after a set time. The doctor who asked is told that the report is ready. A critical finding is followed by a timer until somebody confirms it.
- New orders for a patient who has died are refused.
- The radiographer and the radiologist read the patient's allergies (they give contrast); they do not record them. Jobs installed earlier receive the right from `job_roles_added_rights_v6.sql` (28 December 2026).
- The safety questions of an examination are the questions of its approved protocol. The name of the protocol and the source of its wording (`title`, `source`) are never asked; the form and the service read the protocol the same way. A protocol saved without questions asks none: the head of imaging approves one with the hospital's questions (first-day set-up offers the pregnancy question for X-ray).
- A report that was signed and sent is shown as it was sent until the verifier accepts it or sends it back. A plain X-ray is asked its dose-area product only, not CT dose values.
- Each handover of a report is recorded with the report version given (clinical V1692). When a verified report is corrected afterwards, the request page and Results to release say that the patient holds an older report, the doctor who asked is told so, and the corrected version can be handed out. The same version is not handed out twice.
- A patient whose record was joined to another one is refused at check-in, with words that say to open the record that is kept and order there.
- An implant or metal answered “yes” and cleared for an MRI needs a written reason (`m12.workflow.mriImplantNoteRequired`, on; clinical V1694). Other machines are unchanged.
- The critical finding record on paper names the doctor to be told, each call with who was reached, and who confirmed. A register or report made from a full list (200 rows) says so, and an unread register cannot be printed.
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

29 settings, from the settings register.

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
| `m12.workflow.criticalAckMinutes` | Minutes to acknowledge a critical finding | `30` | on a page |
| `m12.workflow.criticalEscalationRole` | Role told when nobody acknowledges a critical finding (empty: the doctor on duty) | empty | on a page |
| `m12.workflow.onlyOrderingDoctorAcknowledges` | Only the ordering doctor may acknowledge | off | on a page |
| `m12.workflow.mriImplantNoteRequired` | An implant or metal cleared for an MRI needs a written reason | on | on a page |
| `m12.workflow.paymentBeforeScan` | Payment before the scan (never for emergencies) | on | on a page |
| `m12.workflow.riskyScreeningSecondPerson` | A risky screening is reviewed by someone other than the requester | off | on a page |
| `m12.workflow.scanAfterArrival` | The scanning queue lists a patient only after check-in | on | on a page |
| `m12.workflow.sonographerPreliminaryReports` | Sonographer writes preliminary echography reports | on | on a page |
| `m12.workflow.unreportedAlertMinutes` | Minutes before the doctor is told that images have no report (0: never) | `60` | on a page |
| `m12.workflow.unreportedLookBackDays` | Days back a scan without a report is still told to the doctor | `1` | on a page |
| `m12.workflow.vettingRequired` | A radiologist approves each request first | off | on a page |
| `orderFlow.imagingWalkIn` | Imaging without an appointment | on | on a page |
| `workflowRules.imaging.archive_second_person` | Another person approves the connection to the image archive | on | on a page |
| `workflowRules.imaging.lists_second_person` | Another person approves the lists of the imaging department (safety questions, report forms, critical findings, rooms) | on | on a page |
| `workflowRules.imaging.report_second_reader` | A second reader must verify an imaging report | off | on a page |

How settings work: [configuration](../04-configuration.md).

Never a setting (V1690, the database checks it too):

- An order the radiologist sent back waits for the doctor who asked. Until the doctor sends it again it is not booked, checked in or scanned, and it is on no list of scans to do.
- Safety answers held for the radiologist, or refused, are cleared by the review only, never by asking the patient again.
- A possible pregnancy at arrival goes ahead with a written reason, from the scan room or from the doctor who asked. Ultrasound needs none.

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

## Done when

- [ ] A radiographer checks a patient in from the Arrival queue, without a booking, and records the scan and the dose.
- [ ] The radiologist writes and verifies the report from the Reporting queue.
- [ ] The radiology report is printed on the hospital's printer with the right hospital name, patient, examination and radiologist.
- [ ] The doctor who asked gets the message and opens the verified report in the patient's record.
- [ ] An unpaid outpatient waits for the cashier and goes on after payment. An emergency patient is never stopped.
- [ ] A possible pregnancy or another risky safety answer goes to Screening review, and no scan is recorded before the decision.
- [ ] A critical finding reaches the doctor, and somebody else is told when nobody confirms in time.
- [ ] A radiographer who tries to verify a radiologist's report is refused. The same work is done once in French.

## Not built or not proven

- The handover per report version, the refusal at check-in and the MRI reason (V1692, V1694; 2 January 2027) are written, not yet run with a real database.
- No picture archive and no scanner is connected. A failing viewer never means the study is missing.
- When finance cannot be told of a missing price, only the technical log says so.
- The hospital must enter its rooms, examinations, safety questions, critical findings and report templates.
- The contract lists all operations but describes no answers.
- Automatic tests on GitHub use fictional data; they are not hospital approval.

## In the code

| Item | Values |
|---|---|
| Module ID | M12 |
| File stem | imaging-and-radiology |
| Installation values | `MEDICURIA_M12_ENABLED` and `MEDICURIA_M12_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m12-imaging-v1.json` |
