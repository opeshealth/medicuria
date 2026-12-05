# UI v2.4 clinical layout pass B (2026-12-05)

Scope: notes, diagnoses, observations, allergies, medication (M08), dose administration (M09), nursing (M10), LongitudinalReadWorkspace. Presentation only. Not built, not committed.

## Changed
- Raw ISO dates now go through the hospital date helper (`lib/facility-profile` `showTime`, M29 format and facility zone), with `useFacilityProfile()` so screens re-render when the profile arrives:
  - `components/nursing/NursingWorkbench.tsx`: task due time, task event times.
  - `components/observations/VitalsTrendChart.tsx`: chart start/end labels and chart summary text.
  - `components/medication/MedicationWorkbench.tsx`: handover time (the `<time dateTime>` attribute keeps the ISO value), version effective/recorded times.
  - `components/dose-administration/DoseAdministrationWorkbench.tsx`: scheduled and given times, correction recorded time.
  - `components/allergies/AllergyWorkbench.tsx`: entry recorded time, assessment time, version recorded time.
  - `app/workforce/clinical/LongitudinalReadWorkspace.tsx`: measurement time.
- One navy primary per action group in nursing: Create draft / Publish and Perform / Verify each had two primaries. The primary now follows the plan or task state (DRAFT -> Publish; PERFORMED -> Verify; otherwise Create draft / Perform). Buttons, order, enabled rules and requests are unchanged.

## Checked, no change
- 44px controls, focus-visible outlines, 8px control / 12px panel radius: already met in note-workbench.css, observation-governance.css, vitals-trend.css, nursing-workspace.module.css.
- Tables at 375px: nursing uses a scrolling wrapper; others use shared referrals.module.css (not owned by this pass).
- Medication and dose screens: no warning, confirmation or ordering touched. Values sent to the server (`toISOString` in requests) untouched. The draft "last dose" column in reconciliation shows the user's typed value and was left as is.

## Not done / for others
- M08/M09/M07/diagnoses styling lives in `app/workforce/referrals/referrals.module.css` (shared, outside this lease).

## Tests (node --test)
m04_encounter_screens_web 9/9, m05_note_commands_web 11/11, m05_note_rendering_security 4/4, m06_governance_web 14/14, m06_read_model_fields_web 4/4, m06_vitals_trend 7/7, m07_allergies_web 10/10, m08_medication_web 12/12, m09_medication_web 6/6, m10_nursing_web 5/5, nav_m08_task_navigation 9/9. m10_nurse_workspace_navigation not run: needs the `typescript` package.
