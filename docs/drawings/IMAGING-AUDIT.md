# Imaging audit: what D:\Medicuria has (read only, 13 Dec 2026, main b456d8e1c)

## Service (module M12, services/clinical-core, package org.medicuria.imaging)
- Contract `contracts/openapi/medicuria-m12-imaging-v1.json`; migrations V100-V104, V189, V473 (contrast and dose), runtime-scope R10x.
- Worklists: requests, screening, schedule, acquisition, verification, results (receipts owed), modality-worklist, patient-identifiers.
- Actions: submit request, screening review, book (links an M02 appointment), acquire, cancel (before acquisition), report draft / edit / submit / verify / return / amendment, acknowledge, viewer launch (external PACS), modality worklist sync, patient identifier propose/approve/retire, config draft/approve/retire.
- Life cycle: REQUESTED, SCHEDULED, ACQUIRED, REPORTED, VERIFIED (+ cancelled). Priority ROUTINE/URGENT/ASAP/STAT. Screening CLEARED / PENDING_REVIEW / REVIEW_APPROVED / REVIEW_DECLINED.
- Acquisition: outcome COMPLETED/PARTIAL, study UID, series and image counts (no image data), identity confirmed, contrast agent/volume, CTDIvol, DLP, DAP, fluoroscopy seconds.
- Database rules: verifier differs from author (hardcoded); screening reviewer differs from requester; config maker-checker; reports, events and requests never deleted; hash-chained history.
- Charge capture for imaging exists in operations-core (ChargeCaptureWorker). Statistics: ImagingArea (volumes, turnaround, amendments).

## Permissions
imaging:read, request, schedule, screening-review, acquire, cancel, report, verify, pacs-launch, config-draft, config-approve.
Jobs: Doctor, Radiographer, Radiologist (department-head tick adds approval powers to Radiologist). There is no sonographer job and no imaging reception job.

## Web and mobile
- Seven screens `/workforce/radiology/...`: imaging requests, request and screening, schedule, acquisition worklist, study viewer launch, report editor, verification and amendment (one component, ImagingWorkbench, plus ImagingCommissioning for settings and scanner worklist; OfferedImagingPicker, ImagingList for the national exam list).
- Order drawer in the doctor's consultation; request detail page `/workforce/radiology/requests/[requestId]`.
- Staff mobile imaging tab (apps/workforce-mobile/src/imaging).
- EN and FR.

## Printables
Only P05 "Radiology report", refused unless a verified version exists. No request form, slip, consent, label, register, dose or QC document.

## Gates
Issue #71: dark unless MEDICURIA_M12_ENABLED=true and MEDICURIA_M12_AUTHORIZATION_REF are set. On in the demo with a synthetic reference. Acceptance 0 of 49 verified. PACS profile in deploy/pacs (Orthanc + OHIF), connection is an installation input.

## Settings
Screening protocols, report templates, critical finding definitions, rooms/devices (configuration with approval), PACS addresses, scanner AE titles and time zone, orderFlow.imagingWalkIn (default on). Spec wants `workflowRules.imaging.*` settings (second reader, screening reviewer, acknowledge by requester) that are still hardcoded.

## Gaps against the requested workspace (drawn, labelled "to be built")
1. Vetting/protocol step, return to doctor with a reason.
2. Own room-by-time schedule (today M12 only links an M02 appointment), arrival/check-in, no-show, safety screening at arrival (today answered at order time), arrival queue.
3. Image attach or upload; built-in viewer and its tools.
4. Echography: structured measurement forms, sonographer role.
5. Report addendum as a kind (today amendment only); critical finding communication log (`imaging.critical_finding` has no consumer).
6. Release to patient, results handover receipt, CD/copy issue.
7. Machine register, maintenance and QC (operations-core has generic maintenance_orders only).
8. Radiation dose register screens (values are stored), staff dose badges.
9. Contrast and consumable stock per examination; repeat/reject log.
10. Payment/cover status and imaging tariffs view in the imaging screens.
11. Registers, imaging reports screens, all documents except P05.

## Faults noticed
- Second reader hardcoded (ImagingJdbc verify and migration check `verified_by <> author_id`): a one-radiologist hospital cannot release reports.
- `imaging.critical_finding` event is raised and nobody consumes it.
- Scheduling and screening at order time leave no arrival-day safety check (pregnancy status can be stale).
