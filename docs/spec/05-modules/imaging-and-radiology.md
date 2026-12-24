# Imaging and radiology

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Picture archive not connected. How the work goes, step by step: [workflow page](../../workflows/06-imaging.md). All modules: [module table](README.md).

## Purpose

Takes imaging orders straight from the doctor, schedules rooms, records the examination and the radiologist's report, and links to the image viewer.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Radiographer, Radiologist.
- The department-head tick adds this module's approval powers for: Radiologist.
- Users named in the source architecture: Radiographer; radiologist; ordering clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Imaging requests | `/workforce/radiology/imaging-requests` | Patient, procedure, priority, screening and status | Open imaging request |
| Imaging request and screening | `/workforce/radiology/imaging-request-and-screening` | Procedure, indication, approved contraindication questions, contrast requirements | Submit imaging request |
| Imaging schedule | `/workforce/radiology/imaging-schedule` | Modality, room, slot, preparation and patient arrival | Book examination |
| Acquisition worklist | `/workforce/radiology/acquisition-worklist` | Verified patient, accession, procedure, modality and acquisition status | Confirm acquisition outcome |
| Study viewer launch | `/workforce/radiology/study-viewer-launch` | Accession, patient identifiers, series metadata, PACS availability | Open authorized PACS viewer |
| Radiology report editor | `/workforce/radiology/radiology-report-editor` | Findings, impression, comparison, author and report version | Submit report for verification |
| Radiology verification and amendment | `/workforce/radiology/radiology-verification-and-amendment` | Report, study references, reviewer, signature and amendment reason | Verify report |

## Main workflows

- Life cycle: requested → scheduled → acquired → reported → verified; amendment and cancellation history.
- Request and schedule, perform identity/procedure checks, acquire, report and verify; viewer failures do not imply missing studies.
- Owner, 10 December: an imaging order reaches the radiographer or radiologist directly.
- A failing image viewer never means the study is missing.
- Cross-module journey led from here: Imaging.
- Printed output owned here: radiology report.

## Settings

Made from the settings register on 23 December 2026 (22 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m12.acquisition.machineRequired` | The machine used must be named when a scan is recorded | Off | Yes |
| `m12.config.CRITICAL_FINDING_DEFINITION` | Critical finding definitions | none (entered by the hospital) | Yes |
| `m12.config.REPORT_TEMPLATE` | Radiology report templates | none (entered by the hospital) | Yes |
| `m12.config.SCHEDULING_RESOURCE` | Imaging rooms and devices | none (entered by the hospital) | Yes |
| `m12.config.SCREENING_PROTOCOL` | Imaging screening questions | none (entered by the hospital) | Yes |
| `m12.display.dateLocale` | Date format of imaging screens (empty follows the user's language) | empty | Yes |
| `m12.pacs.dicomwebUrl` | DICOMweb address | none (entered by the hospital) | Yes |
| `m12.pacs.launchSeconds` | Launch token (seconds) | `120` | Yes |
| `m12.pacs.patientIdIssuer` | Issuer of patient numbers | none (entered by the hospital) | Yes |
| `m12.pacs.sessionSeconds` | Viewer session (seconds) | `900` | Yes |
| `m12.pacs.viewerUrl` | Viewer address | none (entered by the hospital) | Yes |
| `m12.pacs.worklistStationAeTitles` | Scanner AE title for each booked station | none (entered by the hospital) | Yes |
| `m12.pacs.worklistUrl` | Worklist service address | none (entered by the hospital) | Yes |
| `m12.pacs.worklistZone` | Time zone of the scanners | none (entered by the hospital) | Yes |
| `m12.workflow.arrivalQuestionsRequired` | No scan before the safety questions are asked at arrival | Off | Yes |
| `m12.workflow.onlyOrderingDoctorAcknowledges` | Only the ordering doctor may acknowledge | Off | Yes |
| `m12.workflow.paymentBeforeScan` | Payment before the scan (never for emergencies) | On | Yes |
| `m12.workflow.riskyScreeningSecondPerson` | A risky screening is reviewed by someone other than the requester | Off | Yes |
| `m12.workflow.scanAfterArrival` | The scanning queue lists a patient only after check-in | On | Yes |
| `m12.workflow.sonographerPreliminaryReports` | Sonographer writes preliminary echography reports | On | Yes |
| `orderFlow.imagingWalkIn` | Imaging without an appointment | On | Yes |
| `workflowRules.imaging.report_second_reader` | A second reader must verify an imaging report | Off | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A report is verified by a second reader | `workflowRules.imaging.report_verifier_differs_from_author` | Off | hardcoded | A radiologist signs own report; second read for trainees only. |
| A failed contrast or safety screening is reviewed by someone other than the requester | `workflowRules.imaging.screening_reviewer_differs` | On | hardcoded | Patient safety. |
| Only the requesting clinician may acknowledge a verified report | `workflowRules.imaging.ack_by_requester_only` | Off | hardcoded | Any treating clinician may acknowledge. |
| Imaging without an appointment | `orderFlow.imagingWalkIn` | On | already a setting | Owner: orders reach imaging directly (10 Dec). |

Refuses until configured (installation must supply a value):

- No screening protocol, imaging room or report template. The installation supplies: rooms and templates entered at installation; screening protocol approved by the radiologist.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 1 file, 47 operations, 0 with a described answer.
- Acceptance: 0 of 49 items in `registers/acceptance/modules/imaging-and-radiology.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- PACS and scheduling connections are installation inputs.

## Open decisions for the owner

None recorded.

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
