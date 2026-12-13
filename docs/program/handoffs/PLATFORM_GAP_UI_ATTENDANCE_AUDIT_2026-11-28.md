# Platform gap, UI and attendance audit — 2026-11-28

Initial systematic report before fixes. One auditor; application code unchanged. **Not deployment-ready or clinically accepted.**

## Coverage

All40modules and261screens are inventoried below and in the JSON. This is source/register coverage, not261visual browser checks. Indexed 2308 source/test files; the existing form scanner found125editable components,169forms and861controls, with zero runtime saves verified by that scan. No hospital writes, database integration tests or device tests were performed in this audit. Full semantic whole-spec review remains pending.

## Findings before implementation

- **P1 UI-TYPOGRAPHY-20-21** — Current web text does not meet the newer user requirement for20/21px body, controls, navigation, labels, tables, dialogs and status. Evidence: `apps/web/app/globals.css:2`. Owner: integration lead/shared UX plus module owners.
- **P1 M24-NURSE-SELF-SERVICE** — No dedicated nurse own-attendance clock-in/out or own-shifts API was found in the inspected M24 API/BFF/client and mobile entrypoint. Evidence: `services/hr-payroll-core/src/main/java/org/medicuria/hr/Api.java:51`. Owner: claude_original M24; P03 identity authority.
- **P1 M24-ONSITE-AUTHORITY** — Hospital-only self check-in enforcement is not implemented in the inspected attendance capture path. Evidence: `services/hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java:303`. Owner: M24 owner with P03/security and institutional operator.
- **P1 M24-DEVICE-PROVENANCE** — The generic authorised capture request accepts source=DEVICE without a device evidence field or verification in this method. Evidence: `services/hr-payroll-core/src/main/java/org/medicuria/hr/TimeService.java:31`. Owner: M24 owner with approved device/security authority.
- **P1 NATIVE-WORKFLOW-LOCKED** — Staff mobile entrypoint remains a deliberately locked prototype rather than nurse attendance/self-service workflow evidence. Evidence: `apps/staff-mobile/App.tsx:29`. Owner: staff/patient native owners and P03 integration.
- **P1 ALL-MODULE-ACCEPTANCE-PENDING** — All40 canonical matrices retain engineeringAccepted=false and coverageComplete=false; hospital production release is DENIED. Evidence: `registers/acceptance/platform.json:1`. Owner: all module owners/integration lead.

- **P1 M24-ATTENDANCE-PENDING-EDIT-LOSS** — Attendance capture fields and staff picker remain editable while the request is pending; successful callback installs captured old cap object and blanks clock fields. Evidence: `apps/web/components/hr/Attendance.tsx:30`. No runtime reproduction executed.
- **P1 M24-MALFORMED-SUCCESS** — HR client reports any HTTP2xx as ok even if response JSON parsing fails or returns null. Evidence: `apps/web/lib/hr/client.ts:50`. No runtime reproduction executed.

Existing M06/M12 context, pending-edit, denial, retry and report-scope findings are referenced from [the earlier findings](FORM_PERSISTENCE_FINDINGS_2026-11-28.json), not duplicated.

## Attendance and nursing self-service

Existing attendance is an HR review/manual capture workflow. It is permission checked, tenant/facility scoped, audited, idempotent and independently approved. These controls do not prove someone is physically at a hospital. The inspected capture method accepts staff identity, timestamps and a DEVICE/MANUAL/IMPORT label from an authorised caller. No nurse own-only check-in/out or server-trusted presence proof was found in this path. This is a missing requested workflow, not evidence an unauthorised nurse bypassed HR permissions.

Plan actor-bound own attendance/shift access and trusted on-site verification with P03/M24 owners. Keep authorised HR manual correction/import separate. Do not implement client GPS, client timestamps or a DEVICE label as the sole authority. Negative cases are listed in the JSON.

## Typography

The new user target20/21px overrides the older16px specification for planning. Current static values include16px global/HR body,14px HR labels/inputs by inheritance,13px HR table headers and14px shell links. An isolated real Chrome CSS fixture at1440×1000 measured body16px, labels/inputs14px, table headers13px, table cells16px, navigation14px and metadata13px. This uses the actual selected CSS files with synthetic HTML; it is not a compiled React application screen or an all-screen visual test. The JSON includes all collected static font-size declarations; responsive/selector precedence remains a runtime check. Headings must retain hierarchy.

## Tests actually run

- Spec extraction accounting: pass;1090module entries,72platform entries,249module screens.
- Module acceptance accounting: pass;40modules,0accepted, all whole-spec coverage incomplete.
- Navigation contract:9passed,0failed,0skipped.
- Form inventory:125components/169forms/861controls; no runtime save claim.

## Module coverage and unknowns

Every module below has source/spec/register inventory reviewed; end-to-end API/database/native actions, all denial/recovery paths, and complete EN/FR visual/accessibility review remain unverified.

| Module | Screens | Owner | Requirements | Acceptance |
|---|---:|---|---:|---|
|M01 Patient registration and master identity; identifiers, merge lineage|6|claude_original|47|Not independently accepted|
|M02 Appointments and resource scheduling|5|claude_original|42|Not independently accepted|
|M03 Triage, emergency intake and queues|5|claude_original|41|Not independently accepted|
|M04 Encounters, admission, transfers, discharge and beds|7|claude_original|50|Not independently accepted|
|M05 Clinical notes, diagnoses and encounter documentation|5|claude_original|42|Not independently accepted|
|M06 Observations, vitals and longitudinal clinical measurements|5|claude_original|41|Not independently accepted|
|M07 Allergies, intolerances and reconciliation|5|claude_original|42|Not independently accepted|
|M08 Medication prescribing and reconciliation|7|claude_original|51|Not independently accepted|
|M09 Medication administration and dose records|5|claude_original|44|Not independently accepted|
|M10 Nursing care plans, inpatient tasks and handovers|5|claude_original|41|Not independently accepted|
|M11 Laboratory, specimens and result verification|9|claude_original|57|Not independently accepted|
|M12 Imaging, radiology workflow and PACS references|7|claude_original|49|Not independently accepted|
|M13 Pharmacy dispensing and medication inventory|7|claude_original|50|Not independently accepted|
|M14 Surgery, theatre, anesthesia and recovery|6|claude_newest|45|Not independently accepted|
|M15 Blood bank and transfusion|6|claude_newest|45|Not independently accepted|
|M16 Referrals and care transitions|5|claude_newest|42|Not independently accepted|
|M17 Specialty clinical packages|28|claude_newest|109|Not independently accepted|
|M18 Patient portal, mobile access and proxy accounts|9|claude_newest|53|Not independently accepted|
|M19 Charges, invoices, cashier and payment reconciliation|7|claude_newest|50|Not independently accepted|
|M20 Insurance, payer authorization and claims|6|claude_newest|44|Not independently accepted|
|M21 Procurement and supplier management|6|claude_original|45|Not independently accepted|
|M22 General stores and non-medication inventory|5|claude_original|41|Not independently accepted|
|M23 Assets, biomedical maintenance and facilities|5|claude_original|40|Not independently accepted|
|M24 Human resources, staffing and payroll|6|claude_original|43|Not independently accepted|
|M25 Transport and ambulance coordination|5|claude_original|40|Not independently accepted|
|M26 Catering and dietary orders|4|claude_original|37|Not independently accepted|
|M27 Mortuary and decedent release|5|claude_original|41|Not independently accepted|
|M28 Hospital operations and business intelligence|5|claude_newest|40|Not independently accepted|
|M29 Facility, department, location and service configuration|4|claude_newest|37|Not independently accepted|
|M30 Terminology, formularies and clinical rule content|5|claude_newest|42|Not independently accepted|
|M31 Forms, templates, documents and signatures|6|claude_newest|45|Not independently accepted|
|M32 Consent, privacy and disclosure governance|5|claude_newest|43|Not independently accepted|
|M33 Identity, access and workforce privileges|7|claude_newest|47|Not independently accepted|
|M34 Audit, provenance and evidence retention|5|claude_newest|41|Not independently accepted|
|M35 Interoperability and API developer product|6|claude_newest|44|Not independently accepted|
|M36 Device, analyzer and bedside gateway integration|5|claude_newest|42|Not independently accepted|
|M37 Notifications, communication and escalation|4|claude_newest|38|Not independently accepted|
|M38 Offline synchronization and ownership reconciliation|5|claude_newest|42|Not independently accepted|
|M39 Tenant and cell lifecycle, routing and fleet releases|5|claude_newest|40|Not independently accepted|
|M40 Reliability, backup, recovery and operational telemetry|6|claude_newest|46|Not independently accepted|

## Screen coverage

| Screen | Source navigation destination | Browser/workflow status |
|---|---|---|
|G-S01|`/workforce/clinical/G-S01`|Not executed / unverified|
|G-S02|`/workforce/clinical/G-S02`|Not executed / unverified|
|G-S03|`/workforce/clinical/G-S03`|Not executed / unverified|
|G-S04|`/workforce/clinical/G-S04`|Not executed / unverified|
|G-S05|`/workforce/clinical/G-S05`|Not executed / unverified|
|G-S06|`/workforce/clinical/G-S06`|Not executed / unverified|
|G-S07|`/workforce/clinical/G-S07`|Not executed / unverified|
|G-S08|`/workforce/clinical/G-S08`|Not executed / unverified|
|G-S09|`/workforce/clinical/G-S09`|Not executed / unverified|
|G-S10|`/workforce/clinical/G-S10`|Not executed / unverified|
|G-S11|`/workforce/clinical/G-S11`|Not executed / unverified|
|G-S12|`/workforce/clinical/G-S12`|Not executed / unverified|
|M01-S01|`/workforce/clinical/M01-S01`|Not executed / unverified|
|M01-S02|`/workforce/clinical/M01-S02`|Not executed / unverified|
|M01-S03|`/workforce/clinical/M01-S03`|Not executed / unverified|
|M01-S04|`/workforce/clinical/M01-S04`|Not executed / unverified|
|M01-S05|`/workforce/clinical/M01-S05`|Not executed / unverified|
|M01-S06|`/workforce/clinical/M01-S06`|Not executed / unverified|
|M02-S01|`/workforce/clinical/M02-S01`|Not executed / unverified|
|M02-S02|`/workforce/clinical/M02-S02`|Not executed / unverified|
|M02-S03|`/workforce/clinical/M02-S03`|Not executed / unverified|
|M02-S04|`/workforce/clinical/M02-S04`|Not executed / unverified|
|M02-S05|`/workforce/clinical/M02-S05`|Not executed / unverified|
|M03-S01|`/workforce/clinical/M03-S01`|Not executed / unverified|
|M03-S02|`/workforce/clinical/M03-S02`|Not executed / unverified|
|M03-S03|`/workforce/clinical/M03-S03`|Not executed / unverified|
|M03-S04|`/workforce/clinical/M03-S04`|Not executed / unverified|
|M03-S05|`/workforce/clinical/M03-S05`|Not executed / unverified|
|M04-S01|`/workforce/clinical/M04-S01`|Not executed / unverified|
|M04-S02|`/workforce/clinical/M04-S02`|Not executed / unverified|
|M04-S03|`/workforce/clinical/M04-S03`|Not executed / unverified|
|M04-S04|`/workforce/clinical/M04-S04`|Not executed / unverified|
|M04-S05|`/workforce/clinical/M04-S05`|Not executed / unverified|
|M04-S06|`/workforce/clinical/M04-S06`|Not executed / unverified|
|M04-S07|`/workforce/clinical/M04-S07`|Not executed / unverified|
|M05-S01|`/workforce/clinical/M05-S01`|Not executed / unverified|
|M05-S02|`/workforce/clinical/M05-S02`|Not executed / unverified|
|M05-S03|`/workforce/clinical/M05-S03`|Not executed / unverified|
|M05-S04|`/workforce/clinical/M05-S04`|Not executed / unverified|
|M05-S05|`/workforce/clinical/M05-S05`|Not executed / unverified|
|M06-S01|`/workforce/clinical/M06-S01`|Not executed / unverified|
|M06-S02|`/workforce/clinical/M06-S02`|Not executed / unverified|
|M06-S03|`/workforce/clinical/M06-S03`|Not executed / unverified|
|M06-S04|`/workforce/clinical/M06-S04`|Not executed / unverified|
|M06-S05|`/workforce/clinical/M06-S05`|Not executed / unverified|
|M07-S01|`/workforce/clinical/M07-S01`|Not executed / unverified|
|M07-S02|`/workforce/clinical/M07-S02`|Not executed / unverified|
|M07-S03|`/workforce/clinical/M07-S03`|Not executed / unverified|
|M07-S04|`/workforce/clinical/M07-S04`|Not executed / unverified|
|M07-S05|`/workforce/clinical/M07-S05`|Not executed / unverified|
|M08-S01|`/workforce/clinical/M08-S01`|Not executed / unverified|
|M08-S02|`/workforce/clinical/M08-S02`|Not executed / unverified|
|M08-S03|`/workforce/clinical/M08-S03`|Not executed / unverified|
|M08-S04|`/workforce/clinical/M08-S04`|Not executed / unverified|
|M08-S05|`/workforce/clinical/M08-S05`|Not executed / unverified|
|M08-S06|`/workforce/clinical/M08-S06`|Not executed / unverified|
|M08-S07|`/workforce/clinical/M08-S07`|Not executed / unverified|
|M09-S01|`/workforce/clinical/M09-S01`|Not executed / unverified|
|M09-S02|`/workforce/clinical/M09-S02`|Not executed / unverified|
|M09-S03|`/workforce/clinical/M09-S03`|Not executed / unverified|
|M09-S04|`/workforce/clinical/M09-S04`|Not executed / unverified|
|M09-S05|`/workforce/clinical/M09-S05`|Not executed / unverified|
|M10-S01|`/workforce/clinical/M10-S01`|Not executed / unverified|
|M10-S02|`/workforce/clinical/M10-S02`|Not executed / unverified|
|M10-S03|`/workforce/clinical/M10-S03`|Not executed / unverified|
|M10-S04|`/workforce/clinical/M10-S04`|Not executed / unverified|
|M10-S05|`/workforce/clinical/M10-S05`|Not executed / unverified|
|M11-S01|`/workforce/clinical/M11-S01`|Not executed / unverified|
|M11-S02|`/workforce/clinical/M11-S02`|Not executed / unverified|
|M11-S03|`/workforce/clinical/M11-S03`|Not executed / unverified|
|M11-S04|`/workforce/clinical/M11-S04`|Not executed / unverified|
|M11-S05|`/workforce/clinical/M11-S05`|Not executed / unverified|
|M11-S06|`/workforce/clinical/M11-S06`|Not executed / unverified|
|M11-S07|`/workforce/clinical/M11-S07`|Not executed / unverified|
|M11-S08|`/workforce/clinical/M11-S08`|Not executed / unverified|
|M11-S09|`/workforce/clinical/M11-S09`|Not executed / unverified|
|M12-S01|`/workforce/clinical/M12-S01`|Not executed / unverified|
|M12-S02|`/workforce/clinical/M12-S02`|Not executed / unverified|
|M12-S03|`/workforce/clinical/M12-S03`|Not executed / unverified|
|M12-S04|`/workforce/clinical/M12-S04`|Not executed / unverified|
|M12-S05|`/workforce/clinical/M12-S05`|Not executed / unverified|
|M12-S06|`/workforce/clinical/M12-S06`|Not executed / unverified|
|M12-S07|`/workforce/clinical/M12-S07`|Not executed / unverified|
|M13-S01|`/workforce/clinical/M13-S01`|Not executed / unverified|
|M13-S02|`/workforce/clinical/M13-S02`|Not executed / unverified|
|M13-S03|`/workforce/clinical/M13-S03`|Not executed / unverified|
|M13-S04|`/workforce/clinical/M13-S04`|Not executed / unverified|
|M13-S05|`/workforce/clinical/M13-S05`|Not executed / unverified|
|M13-S06|`/workforce/clinical/M13-S06`|Not executed / unverified|
|M13-S07|`/workforce/clinical/M13-S07`|Not executed / unverified|
|M14-S01|`/workforce/clinical/M14-S01`|Not executed / unverified|
|M14-S02|`/workforce/clinical/M14-S02`|Not executed / unverified|
|M14-S03|`/workforce/clinical/M14-S03`|Not executed / unverified|
|M14-S04|`/workforce/clinical/M14-S04`|Not executed / unverified|
|M14-S05|`/workforce/clinical/M14-S05`|Not executed / unverified|
|M14-S06|`/workforce/clinical/M14-S06`|Not executed / unverified|
|M15-S01|`/workforce/blood-bank/M15-S01`|Not executed / unverified|
|M15-S02|`/workforce/blood-bank/M15-S02`|Not executed / unverified|
|M15-S03|`/workforce/blood-bank/M15-S03`|Not executed / unverified|
|M15-S04|`/workforce/blood-bank/M15-S04`|Not executed / unverified|
|M15-S05|`/workforce/blood-bank/M15-S05`|Not executed / unverified|
|M15-S06|`/workforce/blood-bank/M15-S06`|Not executed / unverified|
|M16-S01|`/workforce/clinical/M16-S01`|Not executed / unverified|
|M16-S02|`/workforce/clinical/M16-S02`|Not executed / unverified|
|M16-S03|`/workforce/clinical/M16-S03`|Not executed / unverified|
|M16-S04|`/workforce/clinical/M16-S04`|Not executed / unverified|
|M16-S05|`/workforce/clinical/M16-S05`|Not executed / unverified|
|M17-S01|`/workforce/specialties/M17-S01`|Not executed / unverified|
|M17-S02|`/workforce/specialties/M17-S02`|Not executed / unverified|
|M17-S03|`/workforce/specialties/M17-S03`|Not executed / unverified|
|M17-S04|`/workforce/specialties/M17-S04`|Not executed / unverified|
|M17-P01-S01|`/workforce/clinical/M17-P01-S01`|Not executed / unverified|
|M17-P01-S02|`/workforce/clinical/M17-P01-S02`|Not executed / unverified|
|M17-P01-S03|`/workforce/clinical/M17-P01-S03`|Not executed / unverified|
|M17-P02-S01|`/workforce/clinical/M17-P02-S01`|Not executed / unverified|
|M17-P02-S02|`/workforce/clinical/M17-P02-S02`|Not executed / unverified|
|M17-P02-S03|`/workforce/clinical/M17-P02-S03`|Not executed / unverified|
|M17-P03-S01|`/workforce/clinical/M17-P03-S01`|Not executed / unverified|
|M17-P03-S02|`/workforce/clinical/M17-P03-S02`|Not executed / unverified|
|M17-P03-S03|`/workforce/clinical/M17-P03-S03`|Not executed / unverified|
|M17-P04-S01|`/workforce/clinical/M17-P04-S01`|Not executed / unverified|
|M17-P04-S02|`/workforce/clinical/M17-P04-S02`|Not executed / unverified|
|M17-P04-S03|`/workforce/clinical/M17-P04-S03`|Not executed / unverified|
|M17-P05-S01|`/workforce/clinical/M17-P05-S01`|Not executed / unverified|
|M17-P05-S02|`/workforce/clinical/M17-P05-S02`|Not executed / unverified|
|M17-P05-S03|`/workforce/clinical/M17-P05-S03`|Not executed / unverified|
|M17-P06-S01|`/workforce/clinical/M17-P06-S01`|Not executed / unverified|
|M17-P06-S02|`/workforce/clinical/M17-P06-S02`|Not executed / unverified|
|M17-P06-S03|`/workforce/clinical/M17-P06-S03`|Not executed / unverified|
|M17-P07-S01|`/workforce/clinical/M17-P07-S01`|Not executed / unverified|
|M17-P07-S02|`/workforce/clinical/M17-P07-S02`|Not executed / unverified|
|M17-P07-S03|`/workforce/clinical/M17-P07-S03`|Not executed / unverified|
|M17-P08-S01|`/workforce/clinical/M17-P08-S01`|Not executed / unverified|
|M17-P08-S02|`/workforce/clinical/M17-P08-S02`|Not executed / unverified|
|M17-P08-S03|`/workforce/clinical/M17-P08-S03`|Not executed / unverified|
|M18-S01|`/portal/patient?screen=M18-S01`|Not executed / unverified|
|M18-S02|`/portal/patient?screen=M18-S02`|Not executed / unverified|
|M18-S03|`/portal/patient?screen=M18-S03`|Not executed / unverified|
|M18-S04|`/portal/patient?screen=M18-S04`|Not executed / unverified|
|M18-S05|`/portal/patient?screen=M18-S05`|Not executed / unverified|
|M18-S06|`/portal/patient?screen=M18-S06`|Not executed / unverified|
|M18-S07|`/workforce/clinical/M18-S07`|Not executed / unverified|
|M18-S08|`/portal/patient?screen=M18-S08`|Not executed / unverified|
|M18-S09|`/portal/patient?screen=M18-S09`|Not executed / unverified|
|M19-S01|`/workforce/revenue/billing?screen=M19-S01`|Not executed / unverified|
|M19-S02|`/workforce/revenue/billing?screen=M19-S02`|Not executed / unverified|
|M19-S03|`/workforce/revenue/billing?screen=M19-S03`|Not executed / unverified|
|M19-S04|`/workforce/revenue/billing?screen=M19-S04`|Not executed / unverified|
|M19-S05|`/workforce/revenue/billing?screen=M19-S05`|Not executed / unverified|
|M19-S06|`/workforce/revenue/billing?screen=M19-S06`|Not executed / unverified|
|M19-S07|`/workforce/revenue/billing?screen=M19-S07`|Not executed / unverified|
|M20-S01|`/workforce/insurance/M20-S01`|Not executed / unverified|
|M20-S02|`/workforce/insurance/M20-S02`|Not executed / unverified|
|M20-S03|`/workforce/insurance/M20-S03`|Not executed / unverified|
|M20-S04|`/workforce/insurance/M20-S04`|Not executed / unverified|
|M20-S05|`/workforce/insurance/M20-S05`|Not executed / unverified|
|M20-S06|`/workforce/insurance/M20-S06`|Not executed / unverified|
|M21-S01|`/workforce/clinical/M21-S01`|Not executed / unverified|
|M21-S02|`/workforce/clinical/M21-S02`|Not executed / unverified|
|M21-S03|`/workforce/clinical/M21-S03`|Not executed / unverified|
|M21-S04|`/workforce/clinical/M21-S04`|Not executed / unverified|
|M21-S05|`/workforce/clinical/M21-S05`|Not executed / unverified|
|M21-S06|`/workforce/clinical/M21-S06`|Not executed / unverified|
|M22-S01|`/workforce/clinical/M22-S01`|Not executed / unverified|
|M22-S02|`/workforce/clinical/M22-S02`|Not executed / unverified|
|M22-S03|`/workforce/clinical/M22-S03`|Not executed / unverified|
|M22-S04|`/workforce/clinical/M22-S04`|Not executed / unverified|
|M22-S05|`/workforce/clinical/M22-S05`|Not executed / unverified|
|M23-S01|`/workforce/clinical/M23-S01`|Not executed / unverified|
|M23-S02|`/workforce/clinical/M23-S02`|Not executed / unverified|
|M23-S03|`/workforce/clinical/M23-S03`|Not executed / unverified|
|M23-S04|`/workforce/clinical/M23-S04`|Not executed / unverified|
|M23-S05|`/workforce/clinical/M23-S05`|Not executed / unverified|
|M24-S01|`/workforce/clinical/M24-S01`|Not executed / unverified|
|M24-S02|`/workforce/clinical/M24-S02`|Not executed / unverified|
|M24-S03|`/workforce/clinical/M24-S03`|Not executed / unverified|
|M24-S04|`/workforce/clinical/M24-S04`|Not executed / unverified|
|M24-S05|`/workforce/clinical/M24-S05`|Not executed / unverified|
|M24-S06|`/workforce/clinical/M24-S06`|Not executed / unverified|
|M25-S01|`/workforce/clinical/M25-S01`|Not executed / unverified|
|M25-S02|`/workforce/clinical/M25-S02`|Not executed / unverified|
|M25-S03|`/workforce/clinical/M25-S03`|Not executed / unverified|
|M25-S04|`/workforce/clinical/M25-S04`|Not executed / unverified|
|M25-S05|`/workforce/clinical/M25-S05`|Not executed / unverified|
|M26-S01|`/workforce/clinical/M26-S01`|Not executed / unverified|
|M26-S02|`/workforce/clinical/M26-S02`|Not executed / unverified|
|M26-S03|`/workforce/clinical/M26-S03`|Not executed / unverified|
|M26-S04|`/workforce/clinical/M26-S04`|Not executed / unverified|
|M27-S01|`/workforce/clinical/M27-S01`|Not executed / unverified|
|M27-S02|`/workforce/clinical/M27-S02`|Not executed / unverified|
|M27-S03|`/workforce/clinical/M27-S03`|Not executed / unverified|
|M27-S04|`/workforce/clinical/M27-S04`|Not executed / unverified|
|M27-S05|`/workforce/clinical/M27-S05`|Not executed / unverified|
|M28-S01|`/workforce/clinical/M28-S01`|Not executed / unverified|
|M28-S02|`/workforce/clinical/M28-S02`|Not executed / unverified|
|M28-S03|`/workforce/clinical/M28-S03`|Not executed / unverified|
|M28-S04|`/workforce/clinical/M28-S04`|Not executed / unverified|
|M28-S05|`/workforce/clinical/M28-S05`|Not executed / unverified|
|M29-S01|`/workforce/clinical/M29-S01`|Not executed / unverified|
|M29-S02|`/workforce/clinical/M29-S02`|Not executed / unverified|
|M29-S03|`/workforce/clinical/M29-S03`|Not executed / unverified|
|M29-S04|`/workforce/clinical/M29-S04`|Not executed / unverified|
|M30-S01|`/workforce/clinical/M30-S01`|Not executed / unverified|
|M30-S02|`/workforce/clinical/M30-S02`|Not executed / unverified|
|M30-S03|`/workforce/clinical/M30-S03`|Not executed / unverified|
|M30-S04|`/workforce/clinical/M30-S04`|Not executed / unverified|
|M30-S05|`/workforce/clinical/M30-S05`|Not executed / unverified|
|M31-S01|`/workforce/clinical/M31-S01`|Not executed / unverified|
|M31-S02|`/workforce/clinical/M31-S02`|Not executed / unverified|
|M31-S03|`/workforce/clinical/M31-S03`|Not executed / unverified|
|M31-S04|`/workforce/clinical/M31-S04`|Not executed / unverified|
|M31-S05|`/workforce/clinical/M31-S05`|Not executed / unverified|
|M31-S06|`/workforce/clinical/M31-S06`|Not executed / unverified|
|M32-S01|`/workforce/clinical/M32-S01`|Not executed / unverified|
|M32-S02|`/workforce/clinical/M32-S02`|Not executed / unverified|
|M32-S03|`/workforce/clinical/M32-S03`|Not executed / unverified|
|M32-S04|`/workforce/clinical/M32-S04`|Not executed / unverified|
|M32-S05|`/workforce/clinical/M32-S05`|Not executed / unverified|
|M33-S01|`/workforce/access-admin/M33-S01`|Not executed / unverified|
|M33-S02|`/workforce/access-admin/M33-S02`|Not executed / unverified|
|M33-S03|`/workforce/access-admin/M33-S03`|Not executed / unverified|
|M33-S04|`/workforce/access-admin/M33-S04`|Not executed / unverified|
|M33-S05|`/workforce/access-admin/M33-S05`|Not executed / unverified|
|M33-S06|`/workforce/access-admin/M33-S06`|Not executed / unverified|
|M33-S07|`/workforce/access-admin/M33-S07`|Not executed / unverified|
|M34-S01|`/workforce/clinical/M34-S01`|Not executed / unverified|
|M34-S02|`/workforce/clinical/M34-S02`|Not executed / unverified|
|M34-S03|`/workforce/clinical/M34-S03`|Not executed / unverified|
|M34-S04|`/workforce/clinical/M34-S04`|Not executed / unverified|
|M34-S05|`/workforce/clinical/M34-S05`|Not executed / unverified|
|M35-S01|`/workforce/clinical/M35-S01`|Not executed / unverified|
|M35-S02|`/workforce/clinical/M35-S02`|Not executed / unverified|
|M35-S03|`/workforce/clinical/M35-S03`|Not executed / unverified|
|M35-S04|`/workforce/clinical/M35-S04`|Not executed / unverified|
|M35-S05|`/workforce/clinical/M35-S05`|Not executed / unverified|
|M35-S06|`/workforce/clinical/M35-S06`|Not executed / unverified|
|M36-S01|`/workforce/devices/M36-S01`|Not executed / unverified|
|M36-S02|`/workforce/devices/M36-S02`|Not executed / unverified|
|M36-S03|`/workforce/devices/M36-S03`|Not executed / unverified|
|M36-S04|`/workforce/devices/M36-S04`|Not executed / unverified|
|M36-S05|`/workforce/devices/M36-S05`|Not executed / unverified|
|M37-S01|`/workforce/clinical/M37-S01`|Not executed / unverified|
|M37-S02|`/workforce/clinical/M37-S02`|Not executed / unverified|
|M37-S03|`/workforce/clinical/M37-S03`|Not executed / unverified|
|M37-S04|`/workforce/clinical/M37-S04`|Not executed / unverified|
|M38-S01|`/workforce/offline/status`|Not executed / unverified|
|M38-S02|`/workforce/offline/queue`|Not executed / unverified|
|M38-S03|`/workforce/offline/conflicts`|Not executed / unverified|
|M38-S04|`/workforce/offline/transfers`|Not executed / unverified|
|M38-S05|`/workforce/offline/history`|Not executed / unverified|
|M39-S01|`/workforce/fleet/fleet`|Not executed / unverified|
|M39-S02|`/workforce/fleet/provisioning`|Not executed / unverified|
|M39-S03|`/workforce/fleet/qualification`|Not executed / unverified|
|M39-S04|`/workforce/fleet/releases`|Not executed / unverified|
|M39-S05|`/workforce/fleet/migration`|Not executed / unverified|
|M40-S01|`/workforce/reliability/health`|Not executed / unverified|
|M40-S02|`/workforce/reliability/incidents`|Not executed / unverified|
|M40-S03|`/workforce/reliability/backups`|Not executed / unverified|
|M40-S04|`/workforce/reliability/recovery`|Not executed / unverified|
|M40-S05|`/workforce/reliability/validation`|Not executed / unverified|
|M40-S06|`/workforce/reliability/telemetry`|Not executed / unverified|

## Next review

Use [the staged remediation plan](PLATFORM_AUDIT_REMEDIATION_PLAN_2026-11-28.md). No fixes are authorised by this report alone. Reconcile the synthetic compose blocker, provision approved identity/attendance authority, then execute scoped database/browser/native tests. Source presence, accounting checks and a green build are not institutional acceptance.
