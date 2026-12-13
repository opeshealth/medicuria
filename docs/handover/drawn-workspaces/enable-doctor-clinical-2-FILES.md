# Doctor clinical lists: every drawn control on (owner order 14 Dec 2026)

Base: `claude/drawn-doctor-clinical` (e65993ea7). Area: Results inbox, Orders and prescriptions, Referrals, Clinical documents (2-doctor.html).
Not touched: patient record, consultation, page.tsx routing (already sends M11-S08/S09, M12-S07, M08-S01, M11-S02, M16-S01/S05, M31-S04/S05 to these drawn pages for R01/R03/R04, so the Open links stay on the drawn pages).

## Copy-in order (paths relative to D:\Medicuria)
1. `apps/web/components/doctor-drawn/results/not-yet.tsx` (new): `NOT_CONNECTED`, `NOT_CONNECTED_LIST`, `NotYet` (enabled drawn button; shows the notice or opens a form), `NotYetForm` (drawn side form; last step shows the notice).
2. `apps/web/components/doctor-drawn/results/kit.tsx`: `Disabled` is now `export {NotYet as Disabled}` (every former disabled drawn button is on).
3. `apps/web/components/doctor-drawn/results/DrawnResultsInbox.tsx`
4. `apps/web/components/doctor-drawn/orders/DrawnOrders.tsx`
5. `apps/web/components/doctor-drawn/referrals/DrawnReferrals.tsx`
6. `apps/web/components/doctor-drawn/documents/DrawnClinicalDocuments.tsx`
7. `tests/doctor_drawn_clinical_on.test.mjs` (new)
Other files in these four folders are unchanged copies of the base.

Note: the other doctor agent (`enable-doctor-clinical`) has its own `doctor-drawn/NotConnectedForm.tsx` with the same notice text. Mine lives under `results/` so the two do not clash; they can be merged into one later.

## Checklist (drawn state -> built)
| Drawn state | Status |
|---|---|
| results-inbox: tabs To review / Critical / Waiting / Reviewed | Built, real reads (unchanged) |
| results-inbox: chips All, Laboratory, X-ray & CT, Ultrasound, Heart | Built, real (unchanged) |
| results-inbox: chip Blood | ON: opens, says "not connected: nothing to show" |
| results-inbox: Waiting row Remind | ON: side form (Message) -> notice |
| results-open / results-open-critical: "What did you do?" | ON for lab and imaging (imaging choice not kept; note read out) |
| results-open: Acknowledge and record, then next | Built, real (unchanged) |
| results-open: Prescribe, Repeat test, Print | Built, real (unchanged); no-visit cases now on and say nothing was saved |
| results-open: Call patient, Admit, Follow-up | ON: side forms -> notice |
| results-open: Full record | ON -> notice (record page belongs to the other agent) |
| orders: tiles, All/Prescriptions/Laboratory/Imaging, list, charts | Built, real (unchanged) |
| orders: Blood tab | ON: opens, "not connected: nothing to show" |
| orders-transfusion | ON: drawn form (Patient, Product, Units 1-4, Urgency, Haemoglobin, Why it is needed, consent tick, Send to blood bank) -> notice |
| orders-open-rx / -lab / orders-result | Built, real cancel / stop / order again / view result (unchanged) |
| orders-open: Ask the department | ON: side form (Question) -> notice |
| orders-open: Order again (rx, imaging), Full record | ON -> notice |
| orders-new | Built; patient select and Continue are on (Continue with no visit says choose a patient first) |
| referrals: list, tabs, charts, Refer a patient | Built, real (unchanged) |
| referrals-new: Send to (consent) select, Sign and send | ON; if blocked, says why plus the notice |
| referrals-open: Authorize, Send, Make urgent, Cancel referral | Built, real (unchanged) |
| referrals-open: Send reminder, cancel reason text | ON (reminder -> notice; reason text typed, not kept) |
| referrals-reply: Read and close, reply text, Mark attended before hand-over, Open patient record | ON -> notice |
| referrals: Print letter | Built (unchanged) |
| documents: list, tabs, Open | Built, real (unchanged) |
| documents: New sick certificate / discharge summary / referral letter / medical report | ON: drawn forms (sick: Patient, Unfit from, To (included), May do light work, Text, Preview and sign, Save draft) -> notice |
| documents-open: Edit, Sign | ON; non-author is told why instead of a dead button; real save/sign unchanged |
| documents-open: Patient select in edit, signing PIN field | ON (PIN is typed; the sign command does not take it yet) |
| documents-open: Send to the patient | ON: side form -> notice |
| documents-open: Print, Show in French | Built (unchanged) |

## Tests
- `tsc --noEmit -p apps/web/tsconfig.json` on an overlay outside D:\Medicuria: 0 errors.
- Second order: tsc on drawn-dashboards 2a61ecc10 + this folder: 0 errors. doctor_* tests: 38/40 pass; the 2 failures are drawn-dashboards' own (old pages/*.tsx still on disk; AppShell canListAreas regex), unchanged by this folder.
- `node --test tests/doctor_drawn_clinical_on.test.mjs tests/doctor_drawn_pages.test.mjs`: 12/12 pass (3 new).
- `kit_accessibility`: 1 failure (24-43px controls in base `documents.module.css`, `referrals.module.css`, `results/page.module.css`; those CSS files are unchanged from the base, so it is pre-existing). `button_consistency` could not scan the overlay (space in the temp path, ENOENT); run it in D:\Medicuria.
- Not run: browser screenshots of the built pages (needs the running stack); the drawing was served on 127.0.0.1:4637 and compared against the earlier captures in `total-doctor-clinical-work/shots`.

---
## Update (14 Dec, second order): web-only merge onto origin/claude/drawn-dashboards (2a61ecc10) and string pass

### Merge (web only)
Everything in this folder is the web part of `claude/drawn-doctor-clinical`, resolved against drawn-dashboards 2a61ecc10. services/, contracts/, registers/, tools/ and `apps/web/lib/facility-configuration/facility-settings.json` (generated from the register) are left out. No web file calls the new note-signing setting endpoint; with the old backend, signing a draft is refused by the server and the page says so (it still renders).

Shared files, edited in place from drawn-dashboards' version (never an older copy):
- `apps/web/app/workforce/clinical/[screenId]/page.tsx`: adds `screenPath`, the five drawn clinical imports and `DOCTOR_DRAWN`, and the `clinicalDrawn` returns just before drawn-dashboards' `doctorDrawn` map. M16-S04 / M16-S05 stay with drawn-dashboards (Handover, Follow-ups). Removed for doctors: `DrawnFirst` + old `ResultsInbox` / `OrdersPage` on M11-S08 / M08-S01, the unused `DoctorReferralsPage` and `DoctorWorklists` imports, and the physician "Notes to sign" tab on M31-S04.
- `apps/web/components/dashboards/doctor/DoctorDashboard.tsx`: drawn-dashboards' version plus the Resume dialog (imports, state, button, `<ResumeDialog>`).
- `tests/doctor_drawn_pages.test.mjs`, `tests/doctor_home_drawing.test.mjs`, `tests/doctor_dashboard.test.mjs`: drawn-dashboards' tests plus the clinical tests, renamed to `clinicalDrawn`.
- Not touched: AppShell.tsx, role-nav.json (no clinical change to them).

Other web files from the clinical branch (copy as they are): consultation/*, record/*, drawing.module.css, DrawnSidePanel.tsx, NotConnectedForm.tsx (other agent's final), ConsultationDrawers.tsx, tests/doctor_drawn_consultation.test.mjs (other agent's final), tests/nav_m08_browser.cjs.

Not deleted (still on disk, no doctor route reaches them): components/dashboards/doctor/ResultsInbox.tsx, OrdersPage.tsx, pages/*.tsx. drawn-dashboards' own tests still read ResultsInbox/OrdersPage; delete them together with those tests.

### String pass
- `DOCTOR-STRING-GAPS.md`: every 2-doctor.html phrase not found in any doctor web source (1654 after this pass), by drawing block and owner, with line numbers.
- Built in this pass: `documents/IssueDocument.tsx` ("Issue a document": 1 Fill / 2 Check / 3 Signed and given, Patient, Document with the drawing's 19 kinds in EN and FR grouped as drawn, Check the document, Sign and issue, Change, Save draft, "Choose a patient first"); Referrals "To answer": "Reply to the referring clinician" (Accept and book, Decline and send back, Ask for more information, Mark seen and send reply, Appointment date (if accepting), Message (needed to decline or ask), "Write a short message first").
- Deliberately not copied: success toasts that would claim a save ("Reminder sent to the department", "Referral signed and sent", "Call recorded for") are replaced by the not-connected notice; the drawing's sample records; "Scan the code" (no code on our sheet).
