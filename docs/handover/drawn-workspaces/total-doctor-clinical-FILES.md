# Doctor clinical workflows: total replacement (part done). Files, status, conflicts

Base: D:\Medicuria, branch `claude/doctor-nurse-from-drawings` at d1d320cb2. Nothing was written to D:\Medicuria. Nothing was built, committed or pushed.

## Copy-in order (paths relative to D:\Medicuria)
1. `apps/web/components/doctor-drawn/drawing.module.css` (new)
2. `apps/web/components/doctor-drawn/DrawnSidePanel.tsx` (new)
3. `apps/web/components/doctor-drawn/consultation/consultation-words.ts` (new)
4. `apps/web/components/doctor-drawn/consultation/use-consultation.ts` (new)
5. `apps/web/components/doctor-drawn/consultation/DrawnConsultation.tsx` (new)
6. `apps/web/components/doctor-drawn/consultation/ResumeDialog.tsx` (new)
7. `apps/web/components/doctor-drawn/consultation/DrawnConsultationScreen.tsx` (new)
8. `apps/web/components/consultation/ConsultationDrawers.tsx` (one change: `const ICD10_PRESETS` becomes `export const ICD10_PRESETS`)
9. `apps/web/components/dashboards/doctor/DoctorDashboard.tsx` (shared file, CRLF kept). Changed blocks:
   - two imports;
   - in LargeActions, `resumeOpen` + `useOwnConsultations` + the one-use `takeResumeRequest`;
   - the Resume `<li>` is now a button that opens the drawn list;
   - `<ResumeDialog>` after `</ul>`, which hands over to the workspace.
10. `apps/web/app/workforce/clinical/[screenId]/page.tsx` (shared file). Changed blocks:
   - adds `DrawnConsultationScreen` nextDynamic;
   - adds a `if(physician){…}` block right after the access redirect. It sends M05-S01 to DrawnConsultationScreen, M11-S08 to ResultsInbox, M08-S01 to OrdersPage, M16-S01 to DoctorReferralsPage and M31-S04 to ClinicalDocuments, each alone with no tabs;
   - removes M16-S01 from `doctorPages`;
   - removes the M11-S08 and M08-S01 DrawnFirst lines;
   - removes the physician "Notes to sign" tab from M31-S04.
   - The other agent edits this file too. Merge both changes by hand; do not overwrite.
11. Tests, all in `tests/`:
   - `doctor_drawn_consultation.test.mjs` (new);
   - `doctor_dashboard.test.mjs` (Resume is now a dialog button);
   - `doctor_drawn_pages.test.mjs` (M16-S01 is out of the DrawnFirst list; new test that clinical routes are drawn only);
   - `doctor_home_drawing.test.mjs` (no Notes to sign tab);
   - `nav_m08_browser.cjs`.

## Copied drawing CSS (drawing.module.css)
- Copied from 2-doctor.html:
  - style block 0 (base);
  - block 5 (responsive at 1400px and 859px);
  - block 7 (focus, hover, no shadow);
  - block 12 (tables under 700px);
  - the inline styles of the sections ONE (one-page grid 330px / 1fr / 500px, panel boxes, vitals tiles, pickers), JRN (steps), RES (resume cards) and PRT (result sheet).
- Changes made only to meet AGENTS rules:
  - `.sm`, `.bar .sm`, `.sentBar .sm` and `.gbtn` are at least 44px (the drawing has 27–36px);
  - 48px under 859px for .sm, close, options, ×, View, Resume and Record;
  - z-index uses the `--layer-*` tokens (the drawing used raw numbers);
  - `font-family: var(--font-ui)`;
  - the unused `.btn` rule was dropped because its raw colours fail button_consistency.

## Status per screen (from INVENTORY.md)
| State | Status |
|---|---|
| resume-list | **Built and wired.** The list comes from the server (`?scope=mine-in-consultation`). The chips are read from the note summary, lab orders, diagnoses and prescriptions. Pause reopens the list on the home |
| consult-one (patient bar, 1 Triage, ✓ Vitals, ! Safety, 2 History/exam, 3 Diagnosis/plan, 4 Rx, 5 Lab, 6 Imaging, Send, bottom bar) | **Built and wired.** Draft note: create, write, set sections. Lab orders. Imaging requests with the safety screening. Prescriptions: draft, then interaction screen, then authorize, through the medication service. Coded diagnosis. Acknowledge results. Finish the queue ticket. Idempotent command ids; reload restores the draft |
| Full record, vitals "+ Record", Refer, Document, Follow-up | Built and **disabled**, with a reason for screen readers (no matching backend; see below) |
| 7 Blood picker | Built and **disabled** (M15 has no doctor request endpoint) |
| consult-one-drop-*, chosen, sent, arrived, acked, sign-refused | Built and wired (the drawn toasts are kept) |
| consult-one-result-view (preview panel) | Built and wired: Mark as reviewed, Prescribe, Repeat, Write note, Print. "Open record" is disabled |
| consult-one-signed | Built. It says "Signed" **only when the note is really signed**; otherwise it says the note waits for a second clinician (see conflicts) |
| dlg-admit | Built and wired (`encounter.request_admission`). The Ward field is disabled (no ward choice in the command) |
| steps-0 … steps-5 | Built and wired (same state as the one-page view) |
| record-summary + 11 tabs + record-action-* | **NOT built.** There is no drawn patient record page yet; Full record is disabled |
| results-inbox | Route shows the earlier drawn ResultsInbox alone (no DrawnFirst). **Not rebuilt** with the copied CSS. The open-result panel ("What did you do?") is **not built**: Open still goes to the lab/imaging screen |
| orders, orders-open-*, orders-new, orders-transfusion | Route shows the earlier drawn OrdersPage alone. Detail panels **not built** |
| referrals, -new, -open, -reply | Route shows the earlier drawn ReferralsPage alone. New/open/reply panels **not built** |
| documents, -new-sick, -open-* | Route shows ClinicalDocuments alone (old component; tabs removed). Drawn documents page **not built** |

Nothing extra is shown on the consultation, the resume list or the admit panel. The only additions are the AGENTS 5/6 items listed under CONFLICTS.

## Reachable routes for the doctor (R01, R03, R04), my area
| Route | Status |
|---|---|
| M05-S01 Consultations | Replaced by the drawn screen. With no patient it still shows ConsultationsPage (old list), **not drawn** |
| M11-S08 Results inbox | Earlier drawn page only. Copied-CSS rebuild pending |
| M08-S01 Orders and prescriptions | Earlier drawn page only. Pending |
| M16-S01 Referrals | Earlier drawn page only. Pending |
| M31-S04 Clinical documents | Old ClinicalDocuments only. Pending |
| M05-S02..S05, M06-S01..S04, M07-S01..S03, M11-S09, M11-S01/S02, M12-S01/S02/S07, M08-S02..S07, M09-S01, M16-S02/S05, M31-S05/S06 | **Still the old screens.** The drawn pages' Open links lead to them; they could not be redirected until the drawn detail panels exist |

## Deletion of old UI (owner order): NOT done
No files were deleted. These are kept because other screens render them:
- EncounterOverview, ConsultationOverview, ConsultationDrawers, NoteWorkbench: used by nurses and on M04-S02;
- LabWorkbench, MedicationWorkbench, ReferralWorkbench, ClinicalDocuments: used by lab, pharmacy and records roles;
- DrawnFirst and DoctorWorklists: still used by the other agent's doctor pages and M04-S01.

Old doctor features no longer on doctor routes (deleted from the UI by owner order):
- the second "existing screen" tab on Results inbox, Orders and Referrals;
- the physician "Notes to sign" tab on Clinical documents;
- the old chart, tabs and drawers on M05-S01 for a patient visit.

## CONFLICTS (AGENTS 5/6 over the drawing)
- Control sizes 44/48px (listed above).
- Tabler icons are replaced by Lucide, one stroke width.
- The patient's full name comes from the identity read. MRN shows "—" because there is no MRN field yet.
- A missing sex is "Not recorded"; male or female only.
- Prescription refusals (allergy, interaction, dose) use the one CriticalAlert, with the medication service's own reason.
- Imaging requests ask the modality's approved safety screening (questions and outcome), which the drawing lacks.
- Prescriptions need coded unit, route and frequency (M30 code systems) and a quantity; the drawing has free text.
- The drawing's "Show results arriving" simulator is not built (fake data). Results are re-read every 30 seconds.
- Signing: clinical-core NoteActions requires review by a second clinician before the author signs. "Sign and finish" saves, sends, records and finishes, and signs only a READY note. Its words never claim a signature that did not happen.

## Missing backends (for the tracker)
- Single-author note signing as a facility setting (the reviewer ≠ author rule is hardcoded in NoteActions.java; AGENTS §4).
- Doctor blood-product request (M15).
- Referral from the consultation: no facility list or consent mapping from the drawn form.
- Follow-up booking from a date (scheduling needs slotId and proofId).
- Document templates (sick note and others) and their signing.
- A pause reason on the queue ticket.
- Triage questions beyond the reason and narrative (since when, stiff neck, medicine taken, pregnancy).
- ICD-10 search (only the preset list exists).
- Patient MRN in the identity read.
- Ward choice in `encounter.request_admission`.
- Recording vitals from the consultation (the doctor holds no observation write in this path).

## nav_m08_browser.cjs (CI "M08 real browser navigation")
- Line 54: `shellLang` now uses the header button when it is visible. Otherwise it opens the drawn shell's account menu (`details:has([data-menu-lang]) > summary`) or the bar language menu, presses "EN, …"/"FR, …", waits for `<html lang>` and closes the menu with Escape. Written for playwright-core 1.48.2 (`.and(page.locator(":visible"))`).
- Line 228: **not a permission bug.** Persona "clinician" is the doctor (CLINICAL_DOCTOR in lib/synthetic-preview/oidc.mjs). It has held `medication:read` since 7 December (commits 4f3948906, af62c02ec, 56979e4d4), and a doctor reads medication orders by design, so 200 is correct. The refusal check now signs in "triagenurse", whose CLINICAL_TRIAGE grants hold no medication capability.
- Not run here (it needs the running stack).

## Checks (overlay copy outside D:\Medicuria; node_modules by junction)
- `tsc --noEmit -p apps/web/tsconfig.json`: **0 errors**.
- 33 related test files (doctor_*, consultation_*, m05_*, m08_*, m11_*, m12_*, unified_workspace_*, kit_accessibility, button_consistency, m05_note_rendering_security):
  - all pass except the three listed below;
  - kit_accessibility 27/27 after the CSS fixes;
  - doctor_drawn_consultation 5/5, doctor_dashboard 15/15, doctor_drawn_pages 11/11, doctor_home_drawing 4/4.
- consultation_arrivals (1 failure) and consultation_patient_card (1 failure) fail the same way on unmodified D:\Medicuria. They were already failing before this change.
- button_consistency cannot run in the overlay because the path has a space (`%20` in its URL path). Its rules were run by script on drawing.module.css and are clean after the fixes.

## Not proven
- No signed-in browser run against the real API and PostgreSQL:
  - save and reload;
  - a retry after a lost reply makes no duplicate;
  - the wrong role is refused;
  - EN and FR;
  - desktop and phone widths;
  - screenshots and accessibility evidence.
- METRICS.md was not produced: the built screens were not measured against the drawing metrics.

## PROGRESS LOG (round 2, kept up to date so a restart loses nothing)
- [done 19:27] Note-signing setting `notes.signing_requires_second_review` (default off), clinical-core:
  - files: WorkflowRule.java, NoteActions.java (note.sign accepts the author's own DRAFT when the rule is off; the decision is stamped as Note.singleAuthorSigned and hashed into the audit chain), LongitudinalAuthenticatedGateway.java, ClinicalCaseCore.java, LongitudinalSnapshotCodec.java;
  - tests: NoteSingleAuthorSigningTest, LongitudinalNoteHttpTest, NoteSigningAuthorityPgIntegrationTest;
  - migration V509__m05_note_single_author_signing_rule.sql: catalogue function, read in the writing transaction;
  - register: registers/facility-settings.d/workflow-rules.json, then build_facility_settings.py regenerated apps/web/lib/facility-configuration/facility-settings.json;
  - contracts: medicuria-clinical-workflow-rules-v1.json and medicuria-m040506-restricted-v1.json; tools/write_longitudinal_contract.py;
  - module document docs/spec/05-modules/clinical-notes-and-diagnoses.md; acceptance JSONs.
  - The database cannot use a CHECK of the form `approved_by <> created_by OR single_person_allowed`: notes live only inside the encrypted snapshot (V020), and no column holds a note's status, author or signer. The rule is enforced in the same transaction instead, and the stamp is part of the audit hash. Reason recorded in V509.
- [done 23:15] use-consultation.ts sign(): signs DRAFT or READY; "Sign and finish" now signs as drawn. If the hospital rule is on, the service refuses and the words say the note waits for review.
- [in progress 23:20] Build agents started (brief: scratchpad/tdc-brief-common.md):
  - doctor-drawn/record (patient record);
  - doctor-drawn/results + doctor-drawn/orders;
  - doctor-drawn/referrals + doctor-drawn/documents.
  - Still pending after those: route wiring, secondary screens, deletions, METRICS.md.
- [done 23:50] Build agents finished (each folder is under apps/web/components/doctor-drawn/):
  - record/DrawnPatientRecord.tsx: props {patient,encounter,lang,onConsult,onBack?,onIssueDocument?,onRefer?,onFollowUp?,onOpenReferral?}; tsc clean.
  - results/DrawnResultsInbox.tsx with its open panel, and orders/DrawnOrders.tsx with its detail, new and cancel/stop panels; tsc clean.
  - referrals/DrawnReferrals.tsx (list, new, open, reply) and documents/DrawnClinicalDocuments.tsx (open, write, sign, amend, print); syntax-checked only.
  - Next: route wiring, secondary screens, the referral reply-deadline setting, deletions, overlay tsc and tests, METRICS.md.
- [done 00:20] Wiring:
  - page.tsx has a DOCTOR_DRAWN map: every screen id lit by the drawn menu items opens the drawn page. The old ResultsInbox, OrdersPage and DoctorReferralsPage imports are removed.
  - Consultation: Full record and Open record open DrawnPatientRecord; Refer hands the patient over to the drawn Referrals page; the no-patient view is the drawn resume list.
  - Tests updated: doctor_drawn_pages (route map test; the Results inbox chip and OrdersPage status tests are removed with their pages) and doctor_drawn_consultation.
  - TO DELETE in D:\Medicuria: apps/web/components/dashboards/doctor/ResultsInbox.tsx, OrdersPage.tsx, pages/ReferralsPage.tsx.
