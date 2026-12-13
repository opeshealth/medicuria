# Nurse total replacement (3-nurse.html): what this draft contains

Draft only: nothing here is copied into D:\Medicuria, built, committed or pushed. Base: d1d320cb2. All files are LF.
Done in this pass: the drawn **triage** (queue and the whole triage card) as the nurse's only triage, the route guard that leaves the nurse only the drawn menu's screens, the nurse's Patients without the old identity tab, no "All work areas" for the nurse, and the two CI fixes (sign-and-send section D, journey step 02).
**Not done in this pass** (honest status): the other nurse pages still show what the earlier exact-nurse passes merged, including old panels under the drawn lists (see the route table). They need the same treatment as triage.

## 1. Copy-in order (paths relative to D:\Medicuria)
1. `apps/web/components/nursing/nurse-triage.module.css` (new)
2. `apps/web/components/nursing/NurseTriage.tsx` (new)
3. `apps/web/app/workforce/clinical/[screenId]/page.tsx` (whole file; changes are inside `---- NURSE TOTAL REPLACEMENT ... begin/end ----` blocks: the NurseTriage import, the nurse route guard, the triage branch, the Patients branch)
4. `apps/web/components/app-shell/AppShell.tsx` (whole file; one marked block: `nurseDrawn` hides All work areas for R06)
5. `tests/m03_sign_and_send_harness.mjs` (section D rewritten for the drawn queue; `/drawn` mount of NurseTriage; CSS-module loader fixed so a doubled class such as `.label.label` is scoped)
6. `tests/m03_triage_to_consultation.browser.cjs` (SELECTORS and steps 01 end, 02, 03, 10 follow the drawn path)
7. `tests/unified_workspace_navigation.test.mjs` (the nurse's drawn menu has no All work areas)
8. `registers/acceptance/modules/triage-and-emergency-intake.json` (one implementationProgress entry added at the top; every status stays unverified)
9. `apps/web/components/dashboards/nurse/NurseDashboard.tsx` (whole file; one marked block plus one marked import: a nurse's Inpatients page renders only the drawn head, list, care plans and charts)

## 2. Drawing CSS copied
From the drawing's style blocks (`_inv/style-*.css`): `.page`, `.card` (white, 1px #D9E0E7, radius 9, padding 18, margin-bottom 12), `.who`/`.n`/`.small` (patient card), `.g`, `.row` (flex, gap 10, margin-top 10), `.field` (flex 1 1 170px), `label` (13px 700, margin-bottom 5, 15px navy icon), `.in` (border #C3CCD8, radius 6, padding 0 12, 14px), `.end` (right aligned, margin-top 14), `button.sm` (min-height 48, 15px 600, radius 5, padding 0 16, gap 7), `.pill` and its four tones, `.h2` (19px 700), `#toast` (fixed, bottom 24, #172B4D, white 14px, radius 8, padding 11px 20px). The head, list tools, sort heads, charts and table come from the existing drawn kit (`NursePage.tsx`, `NurseCharts.tsx`), which was itself built from the same drawing values.
Allowed changes, each marked in the CSS file: inputs and selects 44px desktop / 48px phone (drawn 40px), AGENTS.md section 6; focus outlines (`--focus`); toast z-index from `--layer-toast` (kit_accessibility rule); the range pill may wrap on a phone (WCAG 1.4.10).

## 3. The drawn "Triage" press (coordinator's demo finding)
One drawn **Triage** button per row (a `<button>`, mouse and keyboard). Pressing it runs the real steps the stage needs **before** the card opens: first look (when the row is an emergency or a first look is on record), queue (the row's station, or the only station), call, then `ASSESSMENT_BEGIN`; the card opens only after the server accepted them. A patient with no first look yet opens the card at once: the first look is the card's "Danger signs" and is sent first when the nurse signs, followed by queue, call, begin, narrative, readings and the signature. Every step carries a command id kept per case, so a lost reply is resent unchanged and never duplicated; a step already done for the case is never sent again. While the steps run the row's button is `aria-busy` and the other rows' Triage buttons are disabled. A refusal (payment, no station, 401/403, stale revision) is shown in words in the toast and the card does not open.
The old `TriageQueueWorkspace` fallback Link to `/workforce/triage/triage-assessment` is no longer rendered for a nurse at all.

## 4. Nurse routes (role R06 and the jobs that map to it)
Guard: on `/workforce/clinical/[screenId]` a nurse reaches only the ids in `role-nav.json` drawn.R06 plus Help (G-S11), Not found (G-S12) and the profile (G-S06); any other screen redirects to `/workforce/nurse`. No All work areas link. Server permission checks are unchanged.

| Drawn menu item | Route / screens | Status |
|---|---|---|
| My work | /workforce/nurse | NOT DONE in this pass (drawn home from earlier pass; old "my tasks" and task-assignment sections still in NurseDashboard.tsx around lines 1144 and 1378) |
| Triage queue | M03-S01, M03-S03 | **replaced by drawn screen** (NurseTriage) |
| Triage queue | M03-S04 (reassessment) | NOT DONE: still the old screen; no drawn equivalent (drawing has "Triage again", disabled here) |
| Vital signs | /workforce/nurse?view=vitals (M06-S01/S04/S05) | NOT DONE: drawn list from earlier pass; drawn Record form not rebuilt |
| Doctor's orders | ?view=orders (M08-S05) | NOT DONE (Mark done / Cannot do flows not rebuilt) |
| Samples | ?view=samples (M11-S03) | NOT DONE (Collect / Print label / Send not rebuilt) |
| Inpatients | ?view=my-patients (M04-S02, M10-S01, M14-S06) | Drawn page from the earlier pass; **old sections removed for the nurse in this round** (ward census, ward figures, work tabs with My patients / tasks / doses / observations, selected-patient panel, NEWS2 quick card, task assignment, admissions and staffing panels). Drawn workflows behind the rows not re-checked. |
| Medication round | M09-S01..S05 | NOT DONE (drawn Give medicines screen not rebuilt) |
| Ward round | M04-S08 | NOT DONE (WardRound.tsx from earlier pass) |
| Patients | M01-S01, M01-S03 | **replaced by drawn screen** for M01-S01 (old identity tab removed for the nurse); M01-S03 NOT DONE |
| Clinical documents | M31-S04..S06 | NOT DONE |
| My workday | ?view=workday (M37-S01/S02, G-S04) | NOT DONE |
| Tasks | M10-S03, M10-S02, M10-S05 | NOT DONE (old task panel still under the drawn list) |
| Handover | M10-S04, M04-S05, M16-S04 | NOT DONE (old SBAR panel still under the drawn list) |
| Incidents | ?view=incidents (M40-S02) | NOT DONE |
| Team & roster | ?view=team (M24-S01/S03/S04) | NOT DONE |
| Reports | ?view=reports (M28-S04/S05) | NOT DONE |
| Help | G-S11 | NOT DONE (earlier pass) |
| Stock requests | M22-S03 | NOT DONE |
| Anything else (M05, M07, M12, ... and all other clinical screens) | /workforce/clinical/* | **not reachable for this role** (redirect to /workforce/nurse; no menu item, no All work areas) |

Nothing extra shown, per screen: **Triage queue and triage card**: confirmed (no filters, no tabs, no notes, no extra columns; the only addition is "SpO₂ taken on", see CONFLICTS). **Patients (M01-S01)**: the old second tab is gone. All other screens: not confirmed (NOT DONE).

## 5. Deleted by owner order / old UI
- For the nurse, the old triage queue (TriageQueueWorkspace with its filters, next-step links and patient panel: Assess / Reassess / Handover / Chart / Bed board) and the old assessment workspace (TriageAssessmentWorkspace with its tabs, sign card and consultation step) are no longer rendered or linked. **The files stay**: roles without a drawing still use them (R05 and R04 menus list M03-S01/S03; R01 and R08 doctor/reception menus too). Old nurse features the drawing lacks and that are therefore gone from the nurse's UI: queue filters, the patient side panel and its links, reassessment and handover from the queue, escalation buttons on the card, "measurement not taken" with reason, NEWS2 score display on the card, the separate first-look step.
- Patients: the nurse no longer sees the PatientIdentityPanel tab (file stays: other roles use it).
- **Not deleted in this pass** (owner order not yet carried out for these): NurseDashboard.tsx sections using MyNursingTasks and TaskAssignment, NurseInpatientExtras, NursingWorkbench, NurseHandoverRound, HandoverCarryOver, NursingTaskRules, NurseMorePages. They need a check of which undrawn roles (wards, maternity, theatre ...) still render them before removal.
- Tests removed: none. No test tests only deleted UI: the old triage components are still used by other roles and their tests (m03_triage_assessment_web, m03_sign_and_send harness sections A-C, m03_reassess_handover_web) still cover them.

## 6. CONFLICTS (drawing against AGENTS.md sections 4 to 6)
1. Queue order: drawn "longest wait first"; emergencies are put first, then the server's order (section 5 patient safety; triage queue rule).
2. "SpO₂ taken on" (room air / oxygen) added to the card, in the Notes row: NEWS2 scores the two differently and the service requires it with an SpO₂ reading (section 4: automatic safety checks stay on).
3. Inputs and selects 44px / 48px phone (drawn 40px); the row Triage button 32px on a desktop list row (drawn 48px); focus outlines (section 6).
4. Cancel button colours from shared tokens (section 6).
5. Priority: the nurse's priority is sent as a proposal; where the hospital's maker-checker setting needs a second clinician the service refuses it and the nurse is told "A second clinician sets the priority; yours is in the triage note." (server rule, unchanged).

## 7. Backends missing (elements stay in their drawn place, disabled, with a reason for screen readers)
- MRN in the triage list rows and patient card (the facility queue does not send it).
- Signed time for "Triaged today" (arrival time shown).
- Re-triage of a signed case ("Triage again" disabled).
- Arrival mode, since when, allergy answer and pregnancy are stored only inside the triage narrative (no structured fields).
- Choice of triage station when there are several (the row's station or the only one is used; otherwise Triage is disabled with the reason).

## 8. Tests (overlay copy of d1d320cb2 in the scratchpad, junctioned node_modules; removed afterwards)
- `tsc --noEmit -p apps/web/tsconfig.json`: exit 0, no errors.
- Sign-and-send harness (Chrome, English 1280px and French 375px): **34 passed, 0 failed** (`_harness-full2.log`), including the rewritten section D.
- node --test: nurse_dashboard 25/0, nurse_ward_patient_selection 10/0, m03_connected_screens_web 11/0, m03_consultation_flow_web 4/0, m03_ed_board 10/0, m03_emergency_intake_confirmation_web 3/0, m03_emergency_intake_web 8/0, m03_reassess_handover_web 5/0, m03_sign_and_send_bff 13/0, m03_sign_and_send_web 15/0, m03_triage_assessment_web 9/0, m03_triage_handoff_lib 25/0, m06_governance_web 14/0, m06_lifecycle_web 7/0, m06_read_model_fields_web 4/0, m06_synthetic_alert_clients 3/0, m06_vitals_trend 7/0, m08_medication_web 13/0, m10_nurse_workspace_navigation 3/0, m10_nursing_web 5/0, m10_task_direction 10/0, ward_round 14/0, clinical_documents 15/0, a11y_queue_search_drawer_semantics 3/0, unified_workspace_home 11/0, unified_workspace_navigation 24/0 (after the update), kit_accessibility 27/0 (after the z-index token fix).
- button_consistency: cannot run in the scratchpad (it reads the folder through a URL path and the user folder has a space: ENOENT on `Flex%20Network`); environment only, not a code failure. Run it in CI.
- **Journey** `tests/m03_triage_to_consultation.browser.cjs`: rewritten, syntax checked (`node --check`), **not run** (needs the demo stack with real sign-in). Changes: SELECTORS `triageQueue`, `triageStart` (owner NurseTriage.tsx, name `Triage|Trier`), `triageCard`, `card*` field ids, `cardSign`, `triageSigned`; step 01 end finds rows by `tr[data-case-id]`; step 02 presses the drawn Triage on the row and waits for `ASSESSMENT_BEGIN` 200, the card and a reload that reopens it; step 03 fills the drawn card and presses Sign triage, checks narrative, the six readings, attest with the point, QUEUED handoff, the toast and ASSESSED after reload; step 10 checks the drawn card's Sign triage in both languages, card edges and 44px phone controls.
- Measured parity: METRICS.md (drawing against the harness render at the drawing's page widths).

## 9. Not proven
- Nothing was run against the real API, PostgreSQL or the demo: no signed-in browser run, no wrong role / facility refusal seen live, no queue update seen live. The journey test is the check for that.
- Accessibility evidence is limited to the harness checks (reachable buttons, fit, 44px phone controls) and kit_accessibility; no axe run.
- A CI run or a rendered page is not clinical approval.

## 10. Second round (coordinator: finish every page, delete old nurse panels)
Done:
- Nurse Inpatients: old dashboard sections no longer rendered for R06 (see route table).
- M03 acceptance file updated.
Old components checked. None of them is used only by the nurse, so **none was deleted**:
- NurseDashboard.tsx (with MyNursingTasks, TaskAssignment, NurseInpatientExtras, NurseMorePages): ModuleHome renders it for R06, **R07 and R57** (`NURSING_PROFILES`). R07/R57 have no drawing, so the old sections stay for them. NurseMorePages is also imported by HelpAndSafeNavigation (all roles).
- NursingWorkbench.tsx (with NurseHandoverRound, HandoverCarryOver, NursingTaskRules, NurseTasksList, NursePrintSheet, TaskAssignment): every M10 screen for every role, and the doctor's "existing" tab for Tasks and Handover. It stays.
**Not done in this round** (the nurse still sees these as before):
- Tasks (M10-S03), Handover (M10-S04), M10-S02 and M10-S05 render NursingWorkbench. Its drawn head and list come first, and the old task panel, handover form (with carry-over) and task rules follow. A nurse branch is needed that renders the drawn page alone; the drawn workflows are Accept / Done for tasks, and Write / Accept / Send back for handover.
- Medication round (M09), Vital signs record form, Doctor's orders (Mark done / Cannot do), Samples (Collect / Label / Send), the reassessment screen (M03-S04), Patients M01-S03, Clinical documents (M31), My workday, Incidents, Team & roster, Reports, Help, Stock requests (M22) and My work: these are the screens from the earlier passes, not rebuilt from the drawing's CSS in this pass, and not measured.
- These need the same work as triage, one page per change, each tested against the real API. They are too many to finish and test in this run.
Second-round checks on a fresh overlay of d1d320cb2:
- tsc: exit 0.
- node --test: nurse_dashboard 25/0, nurse_ward_patient_selection 10/0, m10_nurse_workspace_navigation 3/0, m10_nursing_web 5/0, unified_workspace_home 11/0, unified_workspace_navigation 24/0, kit_accessibility 27/0.
- `python tools/verify_module_acceptance.py`: no errors.
- The nurse Inpatients page was not rendered in a browser this round.

## 11. Third round: Tasks and Handover for the nurse (item 1 of 6)
Copy in, after the files above:
10. `apps/web/components/nursing/nurse-new-task.module.css` (new): the drawing's `.cx-form`, `.cx-fields`, `.cx-row.end` and `.in` rules. Colours come only from tokens (`--navy`, `--surface`, `--border-soft`, `--surface-subtle`, `--muted`, `--danger`, `--focus`). No new token was needed.
11. `apps/web/components/nursing/NurseNewTask.tsx` (new): the drawn New task card.
12. `apps/web/components/nursing/NurseTasksList.tsx` (whole file): `onOpen` is optional. Without it the task text is plain and the "Open task" button is not shown.
13. `apps/web/components/nursing/NursingWorkbench.tsx` (whole file, marked lines): a `drawnOnly` prop.
14. `app/workforce/clinical/[screenId]/page.tsx`: inside the marked nurse block, `nurse && M10 (not S01)` renders `<NursingWorkbench drawnOnly/>`.
15. `tests/m10_nursing_web.test.mjs`: the `!locked&&` count goes from 13 to 14.
16. `tests/nurse_drawn_tasks.test.mjs` (new).

What the nurse sees:
- **Tasks (M10-S03)**: the drawn head (New task, Report incident), the drawn New task card when it is opened, then the drawn list (tiles, tabs, search, chips, rows with Accept / Done / Cannot do) and its charts.
  - Not rendered any more: the old task panel, the "gated" note and the patient strip.
- **M10-S02**: the same page with New task already open. **M10-S05**: the same Tasks page. The care-plan forms, the review queue and NursingTaskRules are not rendered for her.
- **Handover (M10-S04)**: the drawn top (notes to accept, print, "From today's ward round"), the head, tiles, tabs, list, Open and Send back.
  - Not rendered any more: the "gated" note and the patient strip.
  - Write handover still opens the existing SBAR side panel with carry-over. The drawing's full "Write handover" page is NOT DONE.
- Other roles are unchanged.

New task wiring: the existing directed-task command (`POST encounters/{stay}/tasks`), one command id per intent.
- Patient: from the bed board of the nurse's chosen ward.
- Give to: from the staff directory.
- Due: in facility time.
- Priority: "routine" (FHIR default).
- Category: the hospital's one active task policy is used; when it has several, a "Kind of task" choice appears (CONFLICT below).
- The server decides who may assign (`nursing_task:assign`). A refusal is said in words.

New CONFLICT: "Kind of task" is shown only when the hospital has more than one active task category, because the command needs a governed category and the drawing has none.

Lost from the nurse's UI by owner order: from the task list, opening a task's history, reassign and cancel panel. Verify is kept (see section 12).

Checks (overlay of d1d320cb2):
- tsc: exit 0.
- Tests, all passing: m10_nursing_web 5/0, m10_task_direction 10/0, m10_nurse_workspace_navigation 3/0, nurse_drawn_tasks 4/0, nurse_dashboard 25/0, nurse_ward_patient_selection 10/0, kit_accessibility 27/0, unified_workspace_navigation 24/0.
- Not done: no browser render, no real API.

**Items 2 to 6 NOT DONE**: Medication round (allergy, dose and witness checks), the Vital signs record form with NEWS2, Doctor's orders, Samples, and the M03-S04 reassessment. The nurse still sees the screens from the earlier passes there.

## 12. Task verify (fourth round)
- The drawing has the button: To verify rows show "Verify" (3-nurse.html, `tk:verify`). So this is not a CONFLICT.
- `NurseTasksList.tsx`: on the To verify tab, a task waiting for verification shows the drawn primary "Verify" button. It sends the task's own verify command (`POST tasks/{id}/verify` with `expectedVersion`, one command id per intent), the same command the old task panel sent.
- The answer is said in words: "Saved. The task is verified." / "Enregistré. La tâche est vérifiée." A refusal is said in words too.
- Other roles' Tasks list shows the same drawn button beside their "Open task".
- `tests/nurse_drawn_tasks.test.mjs`: one more case. Results: nurse_drawn_tasks 5/0, m10_nursing_web 5/0, m10_task_direction 10/0.
- tsc on the overlay with the verify change: exit 0.

## 13. Still NOT DONE (this agent's remaining items)
- **Medication round "Give medicines"** (item 2): the drawn screen is not built.
  - The existing M09 workflow is a coded protocol: a pre-administration check with a safety revision, then a second person's witness attestation from their own queue, then coded medicine, unit, route and site, and an identity method.
  - The drawn screen shows free-text fields instead (Amount given, Batch, Expiry, Site, Rate) and a one-screen witness staff ID + PIN.
  - Mapping one onto the other without weakening the allergy, dose and witness checks needs its own change and review. A rushed rebuild here would be a patient-safety risk.
  - The nurse still sees DoseAdministrationWorkbench.
- **Vital signs record form with NEWS2** (item 3), **Doctor's orders** (item 4), **Samples** (item 5), **M03-S04 reassessment** (item 6) and **the drawing's full Write handover page**: not started. The nurse still sees the earlier-pass screens, and Write handover still opens the existing SBAR side panel.
