# Pages 3-4 (clinical journey): sources

> **Before a reprint, check every claim again.** Written in December 2026. Some sources named here were removed since: the first specification (`docs/authority/`), `docs/program/STATUS.md`, `docs/certification/STANDARDS_MAP.md`, `docs/deployment-manager/USER_SPECIFICATION.md` and the old laboratory, theatre and blood bank workbenches. A count of screens from the first specification must not be used.

Paths are relative to the repository root. Module and screen names come from the registers; behaviour statements come from the code named in each row. No figures, customers, dates or prices are used on these pages. The only counts printed are "eight stages" (the brochure's own page plan) and the five bedside checks drawn in the illustration.

## Structure

| Claim on the page | Source |
| --- | --- |
| Eight stages: registration, triage, consultation and records, nursing and medication, laboratory and imaging, theatre, blood bank, discharge | `docs/marketing/brochure/BRIEF.md` page plan; modules M01-M16 in `registers/canonical-modules.json` |
| Module names in the pills (Patient registration, Appointments and scheduling, Triage and emergency intake, Encounters admission and beds, Clinical notes and diagnoses, Observations and vitals, Medication prescribing, Pharmacy dispensing, Medication administration, Nursing care, Laboratory, Imaging and radiology, Surgery and theatre, Blood bank, Referrals and transitions) | `registers/canonical-modules.json` (M01, M02, M03, M04, M05, M06, M08, M13, M09, M10, M11, M12, M14, M15, M16) |
| Screen-level capabilities named in the text | `registers/canonical-screens.json`: M01-S05 Duplicate identity review, M01-S06 Merge approval and lineage, M02-S04 Waitlist and rescheduling, M03-S01..S05, M04-S04 Bed board, M04-S06 Discharge planning, M04-S07 Discharge authorization, M05-S03 Diagnosis and problem list, M05-S05 Signed note and amendments, M08-S04 Medication safety review, M09-S02 Bedside dose verification, M09-S04 Omitted refused or held dose, M13-S03 Clinical release review, M14-S03..S06, M15-S03..S06, M16-S02..S05 |
| No module or screen codes are shown to readers | `AGENTS.md` rule 3 (no screen or module IDs in visible labels) |

## Behaviour statements

| Claim | Source |
| --- | --- |
| A clinician assesses and signs; a second clinician sets the priority; the signer cannot set it | `apps/web/components/triage/TriagePriorityPanel.tsx` (header comment, `maker_checker_required`, action `CLINICIAN_PRIORITY_SET`) |
| Priority labels come from the hospital's own acuity policy; with none, no priority can be set | `apps/web/components/triage/TriagePriorityPanel.tsx` (`noPolicy` text) |
| Arrivals join the triage queue or go through emergency intake | screens M03-S01 Triage queue, M03-S02 Emergency intake |
| Adult NEWS2 and paediatric PEWS scores are calculated from the values entered; trends are charted | `apps/web/components/dashboards/kit/clinical-scores.ts`; `apps/web/components/observations/ObservationCapture.tsx` (scale selector NEWS2/PEWS); `apps/web/components/observations/VitalsTrendChart.tsx` |
| A signed note is amended by a linked amendment | `apps/web/components/notes/NoteWorkbench.tsx` (`amend`, `saveAmend`, `signAmend`) |
| Prescribers see the allergy status on the patient banner (design statement; the allergy module is release-gated, see below) | `apps/web/components/medication/MedicationWorkbench.tsx` (`PatientBanner allergy=`), `apps/web/components/dashboards/kit/Controls.tsx` (`PatientBanner`) |
| Wristband and unit-dose barcode scan fills the identity fields; the nurse confirms the required checks; five checks drawn (patient, medication, dose, route, time) | `apps/web/components/dose-administration/DoseAdministrationWorkbench.tsx` (`bcmaWristband`, `applyBcmaScan`, "Confirm all 5 Rights before submitting", `confirmChecks`); wording of the five checks in the illustration is the standard "five rights" list; field labels in the illustration are the real EN/FR labels from the same file |
| If a scan cannot be made, the reason is recorded (scanner unavailable, wristband unreadable, product code unreadable, verification service unavailable) | same file, `scanReason` options |
| Administration is blocked when the safety inputs are incomplete | `apps/web/components/dose-administration/dose-administration-i18n.ts` (`safetyIncomplete`: "Check unavailable: administration is blocked") |
| Refused, omitted and held doses are recorded | screen M09-S04; `recordOutcome` in the same i18n file |
| Allergy status is an explicit assessment; "not assessed" is never the same as "no known allergies" | `apps/web/components/allergies/allergy-i18n.ts` (`banner`, `stateText_NOT_ASSESSED`) |
| The illustration's banner chip reads "Allergy status shown here" (neutral, no allergy state implied). The patient banner does carry an allergy status line | `apps/web/components/dashboards/kit/Controls.tsx` (`PatientBanner`, `allergyLabel`) |
| Pharmacy has a clinical release review before dispensing (shown only as the pill "Pharmacy dispensing") | screen M13-S03 |
| Laboratory: request, collect, receive, enter, verify and release results | screens M11-S01..S09; `apps/web/components/lab/LabWorkbench.tsx` |
| A critical result closes only on a recorded clinical acknowledgement, never by elapsed time | `apps/web/components/lab/LabWorkbench.tsx` (`noTimeout` text) |
| Imaging: requests, schedule, worklist, report; images open in the hospital's PACS viewer; Medicuria holds no image data | `apps/web/components/imaging/ImagingWorkbench.tsx` (`pacsUnavailable`, `pacsNote`, header comment) |
| Theatre: sign-in, time-out and sign-out checklists use items from approved facility configuration; a screen with missing configuration is disabled with an explicit message | `apps/web/components/m14/M14Workbench.tsx` (header comment, `checklist()`, `notConfigured`) |
| Blood bank: intake and screening, compatibility and reservation, issue and return, bedside check by two people, reaction monitoring and review | screens M15-S01..S06; `apps/web/components/m15/BloodBankWorkbench.tsx` ("Bedside Dual-Person Visual/Barcode Check", `reaction_review_pending`) |
| Compatibility rules are loaded by an independent transfusion-service authority; with no approved rule the action is blocked | `apps/web/components/m15/BloodBankWorkbench.tsx` (`warning` text, `compatibility_policy_not_configured`) |
| Referrals are prepared, accepted, handed over, followed up and closed | screens M16-S02..S05 |
| Laboratory ranges are shown as entered until the hospital configures reference ranges and critical limits (basis for "set by each hospital") | `apps/web/components/lab/LabWorkbench.tsx` (`warning` text) |
| Registration copy: search first; duplicate identity review and approved merges; appointments and waitlists in the same system | screens M01-S01, M01-S05, M01-S06, M02-S04 |
| Each hospital sets its own priority labels, checklists, ranges and compatibility rules; Medicuria claims no clinical approval of them | the four configuration rows above; `AGENTS.md` (clinical approvals are never self-authorised) |
| Each person sees the screens their role needs | role-based access, as permitted by `BRIEF.md` rule 2 |

## Illustration

"Illustration with synthetic data" appears under the screen drawing on page 4. Patient name (Amina Okafor), hospital number (DEMO-0417), ward and bed, barcode values and the drug line (paracetamol 500 mg tablet, oral) are invented. They are placeholders for a layout picture, not clinical guidance. The layout, labels and checks follow the bedside dose verification screen (M09-S02).

## Not verified, please note

- Allergy management: the French banner string in `allergy-i18n.ts` says the module is disabled until independent review (Issue #71); the English string says it is "not yet enabled at your hospital". The brochure describes the design (explicit status, banner display). It does not say the module is switched on or accepted. Please confirm the wording with the product owner before print.
- Production status: no module is independently accepted (`README.md`, `registers/acceptance/platform.json`). These pages make no acceptance, certification or validation claim and say that clinical rules are set by each hospital. Agent D's "what you can run today" box carries the status statement.
- Laboratory barcodes: the code says barcode scanning of specimen labels is not relied on until the printer is validated on site, so the pages do not claim lab barcode scanning.
- NEWS2 and PEWS: the calculators exist in code. The pages say the scores are "calculated from the values entered" and do not claim clinical validation of the thresholds.
- "On paper, a patient's story is split across registers, request forms and folders" is a general description of the problem, not a measured fact.
- Revision 2 (type and colour): body copy is 11 pt, card titles and lead text 14.25 pt, pills and illustration chrome 8 pt, step labels 9.5 pt; all through the shared tokens. Copy was trimmed to fit instead of shrinking type: the flow boxes now show titles only (their descriptions are in the cards below), the "Across every stage" strip was folded into the side note of the illustration (allergy wording) and a closing "Set by your hospital" line (NEWS2/PEWS is already stated in step 3). Teal is no longer used; card top rules are navy.
- Illustrations were checked with Chrome headless (A4, EN and FR); no human proofreading of the French has been done. A native French clinical reader should review the French wording.
