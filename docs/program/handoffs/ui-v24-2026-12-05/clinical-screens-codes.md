# Clinical and patient-access screens: codes, server messages, French

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed by this work. Wording and presentation only: no request, permission check, state rule, validation rule, clinical rule or data sent was changed.

## ACTION NEEDED BEFORE THE NEXT BUILD

Commit `c160e9b3` (made by another worker while this work was in progress) picked up my edit to `apps/web/app/workforce/clinical/SharedOps001Workspace.tsx`. That file now imports `apps/web/lib/clinical/server-message.ts`, which is still untracked. **A build of that commit alone will fail until `server-message.ts` is committed.** Commit it together with the files listed below.

## What was added

One new file: `apps/web/lib/clinical/server-message.ts`.

- `serverMessage(code, lang)`: a plain English or French sentence for server refusal codes that mean the same on every screen (offline, not found, record changed, role not allowed, session check failed, not understood, service not set up, no usable answer). Any other code gets "The request was not accepted. Check the record before trying again. (support code: xyz)" in the screen language. The code's clinical meaning is never guessed.
- `stateLabel(code, lang)`: plain names for record states (ACTIVE, DRAFT, HANDED_OVER, DISCHARGED, ROUTINE …), word for word. A state that is not listed is shown as its own words without underscores.
- `observationStep(operation, lang)`: plain names for observation steps (`observation.capture_correction` → "Record correction").

## Changes by module

**M01 patient registry** — `components/registry/` (`RegistryWorkbench`, `PatientIdentityPanel`, `PatientAttributes`, `MergeGovernance`, `MergeReversal`, `IdentityProofIssue`, `IdentityProofSettings`, `ProvisionalIdentity`), `app/workforce/clinical/ClinicalReadWorkspace.tsx`, `SharedOps001Workspace.tsx`.
"use M01-S05" / "review it in M01-S05" now name the screen ("Duplicate identity review" / « Examen des doublons d'identité »). All "Refused: some_code" messages use plain sentences. Identity status, merge status, restore status, change kind and the status filter show plain names. "Skip to main content", "Checked at:" and "Ready (backend verified)" have French.

**M02 scheduling** — `components/scheduling/SchedulingWorkbench.tsx`.
Plain refusal sentences; the booking-conflict message is a sentence. The record "details" list showed raw database column names (`resource_id`, `offer_expires_at` …): each now has an English and French name. Status, history action and resource type show plain names.

**M03 triage** — `components/triage/TriageCommandPanel.tsx`, `components/TriageCaseWorkspace.tsx`, `app/workforce/clinical/TriageQueueWorkspace.tsx`, `TriageReassessmentReview.tsx`.
Case stage shows plain names in both languages. "Clinical actions locked", "Skip to history" and the language group name have French.

**M04 encounters, admission, beds** — `components/beds/` (`AdtPanel`, `BedBoard`, `WardAdminPanel`), `components/encounters/` (`EncounterCommands`, `EncounterWorklist`), `components/shared-pickers/pickers.tsx`.
Plain refusal sentences. Outcome, release reason and ward privilege lists, the current outcome line, encounter stage and the stage shown in the encounter, triage-case and note pickers use plain names.

**M05 consultation and notes** — `components/notes/NoteWorkbench.tsx`, `components/diagnoses/DiagnosisWorkbench.tsx`, `app/workforce/clinical/LongitudinalReadWorkspace.tsx`.
Note status, diagnosis certainty, role and status show plain names. Diagnosis refusals are plain sentences.

**M06 observations** — `components/observations/` (`ObservationCapture`, `ObservationGovernance`, `ObservationLifecycle`).
"in M06-S02" and "Open M06-S04" now name the screens. "M37 role" and "M37 message template" say "notification". Observation status, policy kind and status, and step names (in the quarantine list and partial-failure message) are plain.

**M07 allergies** — `components/allergies/AllergyWorkbench.tsx`.
Type, category, criticality, clinical status, verification status and reaction severity show plain names in tables and in the form lists. Codes the allergy wording file does not know get the plain sentence.

**M08 medication orders** — `components/medication/MedicationWorkbench.tsx`, `MedicationSettings.tsx`. Plain refusal sentences; order priority and settings status plain.

**M09 medication administration** — `components/dose-administration/DoseAdministrationWorkbench.tsx`. Plain refusal sentences; correction kind plain.

**M10 nursing** — `components/nursing/NursingWorkbench.tsx`. Plain refusal sentences; unknown states no longer show "words (CODE)".

**M11 laboratory** — `components/lab/LabWorkbench.tsx`. "(P03)" removed from the label-printing note. Plain refusal sentences. Order, specimen and result status, priority, result kind and source show plain names.

**M12 imaging** — `components/imaging/ImagingWorkbench.tsx`, `ImagingCommissioning.tsx`. Plain refusal sentences. Priority, screening state, request state, report status, booking status and outcome list plain.

**M13 pharmacy** — `components/pharmacy/PharmacyWorkbench.tsx`, `PharmacySettings.tsx`. Plain refusal sentences. Exception kind, status and proposed outcome, stock and movement status, release decision and queue priority plain.

**M14 theatre** — `components/m14/M14Workbench.tsx`. Case state and laterality show plain names (Left/Gauche, Right/Droite …).

**M15 blood bank** — `components/m15/BloodBankWorkbench.tsx`, `BloodPolicySettings.tsx`. Plain refusal sentences. Unit state (list, filter, heading), reservation status, trace action and states, event kind plain.

**M16 referrals** — `components/referrals/ReferralWorkbench.tsx`. Plain refusal sentences. The "details" list showed raw column names; each now has an English and French name. Status, urgency and owner plain.

In every list where the option text was also the value sent, an explicit `value` with the original code was added, so the data sent is unchanged.

## Tests

Updated, same strictness:
- `tests/m11_lab_web.test.mjs` — asserted the source contains "P03"; now asserts the plain sentence is there and "P03" is not.
- `tests/m05_diagnosis_editor_persistence.browser.mjs` — waited for "invalid_response"; now waits for "The service gave no usable answer. Check the record before trying again."
- `tests/m12_report_context.browser.mjs` — waited for "Action refusée : synthetic unavailable"; now waits for the full French sentence ending "(code d’assistance : synthetic_unavailable)".

Run: all 212 `tests/*.test.mjs` that start no process, before and after. Before: 192 pass, 20 fail (missing packages). After: 192 pass, 20 fail. Two differences, neither from these files: `hospital_documents_contract` now fails on "P01–P18 canonical" (another worker's document-library edit) and `m18_patient_sign_out` now passes.

## Codes left visible on purpose

- Laboratory result interpretation flags (HIGH, CRITICAL_HIGH …): still the code with spaces. Their clinical wording needs a laboratory lead.
- Medication safety findings (`code (severity) detailRef`): rule codes, left as they are.
- Reason codes entered or chosen by staff (block reason, correction reason, movement reason), coding systems (ICD-10, LOINC), test and analyte codes, product and group codes: these are real record content.
- Theatre unknown errors still show "failed: code words" from `lib/m14/m14.ts` (a test imports that file directly, so it cannot import the new helper).
- Unknown server codes everywhere: shown at the end of the general sentence as a support code.

## Not verified

- No TypeScript check, no build, no browser. Every changed file was checked by script for matching imports and re-read at the changed places only.
- The two updated browser tests were not run (no browser packages here).
- French state names are drafts and are not gender-matched to the noun ("Actif", "Vérifié"). A French-speaking clinician should read them, especially triage, theatre and allergy terms.
- If a user switches language while a screen is open, a load failure raised by an already-running list read on six screens (registry, census, bed board, medication settings, imaging, scheduling) can appear in the earlier language until the page reloads.
- `ImagingWorkbench.tsx` keeps a now-unused small helper `label`; harmless.
- Not looked at in this pass: `app/workforce/clinical/UnintegratedScreen.tsx`, `CanonicalRouteDirectory.tsx` and `[screenId]/page.tsx` beyond the code scan (no visible codes found by the scan).
