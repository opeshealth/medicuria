# Pharmacist and laboratory: total swap to the drawn UI

Base: D:\Medicuria `claude/doctor-nurse-from-drawings` at d1d320cb2. Nothing was written to D:\Medicuria; nothing was built, run in Docker, committed or pushed.
Owner orders applied, latest wins: "TOTAL REPLACEMENT of UI", "100% PARITY", "copy the styling from the HTML", "total dashboards and all pages replacement",
"a total swap ... Delete all the old UI ... Ignore that old rule".

## 1. Copy-in order (paths are repo paths; each file here is a full file)

1. `apps/web/lib/app-shell/role-nav.json`: `drawn.R11` and `drawn.R15` gain `"allAreas": false` and `"role"` (4 lines).
2. `apps/web/components/app-shell/AppShell.tsx`: marked `<total-pharmacy-lab>` blocks. `allAreas:false` hides "All work areas" (account menu and sidebar). `data-drawn-role` goes on the shell.
3. `apps/web/components/app-shell/app-shell.module.css`: marked block at the end. Pharmacy sidebar 258px and laboratory sidebar 185px, copied from the drawings.
4. New folder `apps/web/components/pharmacy/drawn/`: `kit.tsx`, `data.ts`, `dispense.tsx`, `PharmacyDrawnPages.tsx`, `route.ts`, `pharmacy-pages.module.css`.
5. New folder `apps/web/components/lab/drawn/`: `LabDrawnFrame.tsx`, `LabFlow.tsx`, `lab-flow.module.css`. Also new: `apps/web/components/lab/lab-drawn-route.ts`.
6. `apps/web/components/lab/LabDrawnPages.tsx`:
   - Results and Patients rows open the drawn panels.
   - Test catalog shows the 3 drawn tabs.
   - The old report chips and "Still pending" are gone, and so is the patients scope line.
7. `apps/web/components/lab/LabPageRoute.tsx`: renders `LabDrawnScreen`.
8. `apps/web/components/lab/LabWorkbench.tsx`: its drawn-page branch (`page` prop) is deleted. It stays for the roles without a drawing.
9. `apps/web/app/workforce/clinical/[screenId]/page.tsx`: marked blocks. For R11 the result is the drawn page or a refusal. For R15 it is the drawn Samples, Worklist or Results page, a drawn page address, or a refusal.
10. `apps/web/components/record-detail/guard.ts`: marked block. For R11, a prescription goes to the Queue with that order and a medicine goes to Drug Information. For R15, a lab order goes to Samples with that order. Every other record page is refused for these two roles.
11. `registers/acceptance/modules/pharmacy-dispensing.json` and `laboratory.json`: one `implementationProgress` line each. No status changed.
12. Tests: `tests/pharmacy_drawn_pages.test.mjs` (new) and `tests/lab_drawn_pages.test.mjs` (updated, see section 8).
13. `apps/web/app/globals.css`: one marked block of 5 new colour tokens (section 2a). Copy before the CSS modules.
14. Browser tests and harnesses (section 8a): `tests/drawn_browser_fixture.mjs`, `tests/pharmacy_drawn_dispense.browser.mjs`,
    `tests/pharmacy_drawn_queue_context.browser.mjs`, `tests/lab_drawn_workspace.browser.mjs` (new); `tests/e2e_nav_drawn.cjs` (new);
    `tests/e2e_nav_m13.cjs`, `tests/e2e_nav_m11.cjs`, `tests/action_palette.browser.cjs` (rewritten).
15. Workflows (full copies of HEAD plus the additions): `.github/workflows/platform-ui-persistence.yml`, `nav-m11-browser.yml`, `nav-m13-browser.yml`.

## 2. Drawing CSS copied

- **5-pharmacy.html.** These blocks went into `pharmacy-pages.module.css` with ids and tags turned into module classes:
  - the first `<style>` block (canvas, `.page`, `.b`, `.q`, tables, `.new`, `#veil` and `#box`, `#toast`);
  - `<style id="pha-css">` (ph-q, ph-sec, ph-line, ph-f, ph-check, ph-bar, ph-cols, ph-paper, ph-lh, ph-seal, ph-dup, ph-sign, ph-two, ph-steps);
  - `<style id="ds-css">` (Stock requests: `.ds-*` became `.ds*`).
- **6-laboratory.html.**
  - Already in `lab-pages.module.css`: `.bar`, `.chip`, `.row`, `.tiles`, `.tile`, `.pill` and tones, `.w`, `.rows`.
  - Newly copied into `lab-flow.module.css`: `.page h2`, `.sub`, `.av`, `.steps`, `#veil` and `#box` (became `.veil` and `.box`), `.m`, `label`, `.in`, `.new`, `#toast`, `.w.r`, `.w.y`, `.w.k`.
  - The sidebar (`.side`, `.nav`) went into app-shell.module.css.
- **Changes to the copied CSS.** The only changes follow AGENTS.md section 5 or 6:
  - controls are 44px (48px on phones), row controls 32px;
  - `var(--font-ui)` replaces the literal Inter;
  - `--layer-*` tokens replace raw z-index;
  - the drawing's 3px #0B4AA2 focus outline is kept.

## 3. Reachable routes, per role

### Pharmacist (R11)

| Route (screen id, query) | Result |
|---|---|
| M13-S01 Prescription Queue | replaced by drawn screen (queue) |
| M13-S01?order=… (and /workforce/prescriptions/orders/…) | replaced by drawn screen: the queue, which opens that order's dispense drawer |
| M13-S02, M13-S05 Dispensing (?view=exceptions) | replaced by drawn screen |
| M08-S01, M09-S01 Patient Medications | replaced by drawn screen |
| M30-S02, M30-S01 Drug Information; M13-S06?medicine=…; /workforce/prescriptions/medicines/… | replaced by drawn screen (the medicine panel) |
| M22-S01 and M13-S06?view=stock (Inventory); M13-S06?batch=…; ?view=count | replaced by drawn screen (the batch panel: quarantine, recall, release) |
| M21-S01, M21-S02 Procurement | replaced by drawn screen |
| M28-S04, M28-S05 Reports | replaced by drawn screen |
| M13-S03 Medication Review | replaced by drawn screen |
| M13-S04 Counselling | replaced by drawn screen |
| M08-S04, M08-S07 Drug Interactions; M13-S03?view=interactions | replaced by drawn screen |
| M13-S06 Stock & Expiry; ?view=expiry; ?view=out | replaced by drawn screen (the tab chosen) |
| M13-S07 Returns & Waste | replaced by drawn screen |
| M33-S01, M33-S03 Users & Roles | replaced by drawn screen |
| M29-S01 and M13-S03?view=settings (Settings) | replaced by drawn screen |
| M22-S03 Stock requests | replaced by drawn screen |
| /workforce (home) | the drawn pharmacy dashboard (DiagnosticsDashboard, earlier drawn work, unchanged here) |
| any other M-screen, other record pages, "All work areas" | not reachable for this role (redirect /workforce?refused=1; menu entry hidden) |

### Laboratory (R15)

| Route | Result |
|---|---|
| M11-S01 to M11-S04 (Samples; ?order=… and /workforce/laboratory/orders/…) | replaced by drawn screen: Samples, with that order's step panel open |
| M11-S05, M11-S06 (Worklist) | replaced by drawn screen |
| M11-S07 to M11-S09 (Results; critical hand-over) | replaced by drawn screen: Results, with the critical panel open when handed over |
| /workforce/laboratory/{results, patients, test-catalog, quality-control, equipment, reagents-and-inventory, reports, team-and-tasks, settings, stock-requests} | replaced by drawn screen (LabDrawnScreen frame) |
| M01-S01/S03, M30-S01, M29-S03, M23-S01, M36-S01, M22-S01/S03, M28-S04/S05, M24-S01/S03 | redirected to the matching drawn page |
| /workforce (home) | the drawn lab dashboard (DiagnosticsDashboard, unchanged here) |
| any other screen, other record pages, "All work areas" | not reachable for this role |

## 4. Status per drawn screen

- Every drawn page and dialog of both drawings is listed in INVENTORY.md.
- **Nothing extra is shown on any page.** This was checked for each page below. The only items the drawing lacks are the CONFLICT items in section 6.

**Pharmacy**

- **Dashboard:** done earlier (not changed here). Nothing extra.
- **Prescription Queue:** done.
  - The dispense drawer covers Give medicine, Second check, Hand over and the label.
  - Its safety notes are allergy, interaction findings, FEFO and the witness.
  - Nothing extra (no urgent strip, no help text).
- **Dispensing:** done. Tabs as drawn; Exceptions has propose and confirm. Nothing extra.
- **Patient Medications:** done. Nothing extra.
- **Drug Information:** done, with the medicine panel. Dose and caution show a dash. Nothing extra.
- **Inventory:** done.
  - Receive, adjust, register batch, decisions, and the batch panel.
  - Move between stores, Restock list and Stock count are disabled with a reason.
  - Nothing extra.
- **Stock & Expiry:** done. Controlled register disabled. Nothing extra.
- **Returns & Waste:** done. Nothing extra.
- **Procurement and Counselling:** drawn structure, empty, actions disabled (no backend). Nothing extra.
- **Medication Review:** done. Nothing extra.
- **Drug Interactions:** done. Nothing extra.
- **Reports:** done. Download disabled. Nothing extra.
- **Users & Roles:** drawn line only. Nothing extra.
- **Settings:** done. Nothing extra.
- **Stock requests:** drawn structure; New request disabled (no stock-office record service). Nothing extra.

**Laboratory**

- **Dashboard:** earlier work. Nothing extra.
- **Samples:** done.
  - 5 chips; Scan disabled; Register sample panel; flow; drawn rows with Next and Reject.
  - Panels: Accept, Collect, Receive or Reject.
  - Nothing extra.
- **Worklist:** done.
  - 4 chips; Print worklist disabled; flow; rows.
  - Panels: Enter result, Validate.
  - Nothing extra.
- **Results:** done.
  - 4 chips. Rows open Validate, Release, Report and Correct, or the Critical panel.
  - Nothing extra (the old report chips and "Still pending" are removed).
- **Patients:** done. Search; rows open the drawn patient panel. Nothing extra (scope line removed).
- **Test catalog:** 3 drawn tabs. The "propose" links go to the settings page (as before). Nothing extra.
- **QC, Equipment, Reagents, Team & Tasks:** drawn structure with dashes and "Not available yet" (no backend). Nothing extra.
- **Reports:** period chips, Print, Export disabled, tiles with dashes. Nothing extra.
- **Settings and Stock requests:** as before. Nothing extra.

## 5. Old UI: deleted by owner order, and what stays

**Deleted by owner order** (gone from these roles' UI):

- **Pharmacist:**
  - the old PharmacyWorkbench screens M13-S01 to S07 for R11, with their tabs, help notes and the urgent strip below 1200px;
  - the old prescription and medicine record pages;
  - the old expiry, out-of-stock and count pages, and the batch page's "dispensed to" trace;
  - substitution decisions as a drawn screen (the existing flow stays reachable from "Change medicine": kept pending owner decision, see CONFLICTS 15);
  - the new-exception form;
  - reservation-release, status-lookup, reconciliation and handover-confirmation controls;
  - the old pharmacy prints (handover sheet; the drawn label stays);
  - the old pharmacy settings panel;
  - "All work areas".
- **Laboratory:**
  - the old LabWorkbench screens M11-S01 to S09 for R15:
    - the order list with its search bar and the Results entered, Verified and Cancelled tabs;
    - the order details panel with its record link;
    - the expected-result worklist;
    - the full request form (indication, constraints, several tests);
    - the critical list with the sweep button and escalation columns;
    - report-level amendment and report sign-off (acknowledge);
  - the report chips including "Still pending";
  - the patients scope line;
  - the test-catalog tabs Critical limits, Rejection reasons, Timer and Waiting for approval (settings approval stays available to administrators on the settings pages);
  - "All work areas".

**Stays in the repository because roles without a drawing still render it.** These two roles never render or link to it:

- `components/pharmacy/PharmacyWorkbench.tsx` with PharmacyDetailPages, PharmacyStockPages, PharmacyPrints, PharmacySettings and their CSS: R12 and any role with M13 access.
- `components/lab/LabWorkbench.tsx` with LabPatientTask, LabSpecimenSteps, LabResultSteps, ExpectedResultWorklist, LabSettings, LabWorklistPrint, OfferedLabPicker and lab-workspace.module.css: R01, R02, R03, R04, R06, R13, R14 and R16.
- Record pages PrescriptionDetail, MedicineDetail and LabOrderDetail: doctors and nurses.

**Shared non-UI helpers the drawn code uses:**

- `lab-kit.tsx`: the context, list hooks and test names. Only its hooks are used, not its OrderList or BenchList.
- `lab-workflow.ts`, `lab-text.ts`, `specimen-label.ts` (the label print).
- `dashboards/kit`: `CriticalAlert` and `StaffPicker`.

**Files deleted:** none. Every old component is still rendered by a role without a drawing; the dead `page` branch of LabWorkbench was removed.

## 6. CONFLICTS (drawing vs AGENTS.md section 5 or 6; the rule was kept)

1. Control height is 44px on desktop and 48px on phones; row controls are 32px. The drawing has 36px, 34px and 32px controls (section 6).
2. Icons are Lucide, not Tabler, with one stroke width (section 6).
3. Pharmacy tables carry `table.list-rows`, which every patient list must use (section 6). The drawing's table look is restored from 768px.
4. Phone widths: pharmacy is static and not zoomed below 1200px, and the panels are full width below 768px. The drawings have no phone layout (section 6, phone widths).
5. One font token, `var(--font-ui)`, replaces the literal Inter. Layering uses the `--layer-*` tokens.
6. The interaction override reason and the acknowledgement check are not drawn (section 5 safety: interaction check).
7. The controlled-medicine witness picker (StaffPicker) is not drawn (section 5: controlled drugs need a witness).
8. Lab receipt asks for the label read-back, which the drawing lacks at receipt; the service requires it (section 5 safety).
9. The lab critical warning uses the platform's one `CriticalAlert` in place of the drawn red `.w.r` line (section 6).
10. In the critical panel, "Who was reached" is a staff select rather than free text; the service needs the staff id (audit, section 5).
11. Some reason fields appear only after the button is pressed, because the service requires a reason (audit):
    - Cancel order shows a reason field, then a confirmation;
    - Return for re-entry shows a reason field.
12. At collection, the sample-type select offers only the ordered type. The drawing lists 4 types; the type comes from the order (safety).
13. When an order has several samples, a "Sample" select appears at collection.
14. A module that is switched off shows a "Not allowed" note.

15. **Kept pending owner decision: patient safety.**
    - Pharmacist substitution decisions (propose, approve by a different person, reject). The drawn drawer's "Change medicine" button, disabled before,
      now opens the existing substitution flow (`PharmacyWorkbench` M13-S02, address `?view=substitution`) with the prescription handed over in memory.
      It is the one older pharmacy screen the pharmacist can reach.
    - Laboratory result amendment (the only correction of a verified result). Already reachable: Results > Released > "Open report" > drawn "Correct"
      posts `results/{id}/amendments`, the same route as the older flow. Report-level amendment and report sign-off stay deleted.

## 7. Missing backends (drawn place kept, disabled or a dash, reason read to screen readers)

- **Pharmacy:**
  - prescription number, item count and grouping;
  - dose, route, frequency and instructions; prescriber, type and validity;
  - patient phone, identity verification and CNPS cover;
  - counselling flag and the counselling list;
  - queue time on GET /queue and handover time on GET /dispenses;
  - barcode scanning; prescription notes;
  - put on hold, ask the doctor, patient instructions;
  - move between stores, restock list, counted stock entry, controlled register list;
  - procurement (purchase orders, suppliers);
  - department stock requests (stock-office record service);
  - drug reference text (usual dose, caution, interaction list);
  - report figures and downloads.
- **Laboratory:**
  - payment status on the request; return to doctor;
  - analyzer list; earlier results in the patient panel;
  - scan by specimen number; print worklist;
  - QC runs; equipment and maintenance; reagent stock; tasks and timetable;
  - report figures by period and section, and median turnaround;
  - test section, price and time; sample container and volume;
  - the "Released" ring count; KPI trends; export.
- The requester name (`requestedByName`), collector name (`collectedByName`), `enteredByName` and `verifiedByName` show a dash when the service does not send them.

## 2a. Colours: only globals.css tokens

Every colour literal in the copied drawing CSS (`pharmacy-pages.module.css`, `lab-flow.module.css`, the marked block of `app-shell.module.css`)
and the one inline colour in `pharmacy/drawn/kit.tsx` is now `var(--token)`. Layout values stay as copied. `batch3_css_token_rules` passes 4/4.
`lab-pages.module.css` (already at HEAD) had literals only in comments.

- **Existing tokens reused (same value):** `--navy` #073656, `--surface` #FFFFFF (also the white text on navy, so dark mode keeps contrast), `--paper` (print preview background),
  `--text` #172B4D, `--muted` #526174, `--link` #0B4AA2, `--border` #D9E0E7, `--border-strong` #CBD2D5, `--surface-subtle` #F3F5F7, `--neutral-fg` #475569,
  `--neutral-bg` #EDF1F5, `--selected-bg` #E8F0FE, `--success` / `--success-bg`, `--warning` / `--warning-bg`, `--danger` / `--danger-bg`, `--overlay`;
  in the sidebar block `--sidebar-bg`, `--sidebar-fg`, `--sidebar-muted`, `--nav-selected` #1F6F94.
- **New tokens in `apps/web/app/globals.css`** (light `:root` only; the print pair sits on `--paper`, white in both themes):
  - `--drawn-ink: #17212B` (stock requests text)
  - `--drawn-canvas: #F5F7F9` (stock requests background)
  - `--drawn-new-bg: #FFFBEB` (lab "Not available yet" tag)
  - `--drawn-print-black: #000000` (printed label lines)
  - `--drawn-print-rule: #777777` (printed table rules)

## 8. Tests

The checks ran in a copy outside D:\Medicuria: HEAD plus these files, with LF line endings, and the node_modules junctions removed afterwards.

**tsc --noEmit (apps/web):** 0 errors. The final run is listed in the hand-off.

**Suites:**

| Suite | Result |
|---|---|
| dashboards_diagnostics | 19/19 |
| pharmacy_detail_pages | 5/5 |
| pharmacy_drawn_pages (new) | 6/6 |
| pharmacy_medicines_list_access | 4/4 |
| pharmacy_selling_unit | 7/7 |
| pharmacy_stock_pages | 6/6 |
| m13_pharmacy_prints | 7/7 |
| m13_pharmacy_web | 8/8 |
| m13_pharmacy_workspace | 6/6 |
| lab_drawn_pages | 12/12 |
| m11_lab_settings | 1/1 |
| m11_lab_web | 7/7 |
| m11_lab_workspace_navigation | 4/4 |
| unified_workspace_home | 11/11 |
| kit_accessibility | 27/27 |
| button_consistency | 6/6 |
| detail_pages | 7/7 |
| settings_view_address | 1/1 |
| clinical_handoff_regressions | 6/6 |
| in_front_dialog_contract | 9/9 |
| web_small_defects_d50 | 6/6 |
| medicine_prescription_detail | 6/6 |
| print_universal_letterhead | 9/9 |

Notes on these runs:

- **button_consistency** was run with its path decoded, because the copy's folder path contains a space.
- **unified_workspace_navigation:** 23/24. Test 6 needs `docs/authority`, which the copy did not include. It passes in D:\Medicuria.
- **specimen-safety.test.mjs** fails the same way in D:\Medicuria (extensionless TS import). This is not caused by this change.

**Tests changed** in `lab_drawn_pages.test.mjs`. They asserted UI that was deleted by owner order:

- "LabWorkbench renders LabDrawnPage" became "LabPageRoute renders LabDrawnScreen".
- The "reportEmpty" item was dropped, because the old report chips are gone.
- "handoffCriticalNotification" became "openCritical".
- "setPatientHandoff" became "openPatient".

**Tests removed:** none. Every other old-UI test still covers code that the roles without a drawing render.

**Rerun after the latest changes** (same method): tsc 0 errors; batch3_css_token_rules 4/4; pharmacy_drawn_pages 6/6 (now also checks the substitution
route and the lab amendment); lab_drawn_pages 12/12; kit_accessibility 27/27; pharmacy_detail_pages 5/5; dark_theme_preview_gate 6/6; control_height_mobile 3/3;
m13_pharmacy_workspace 6/6; m11_lab_workspace_navigation 4/4; dashboards_diagnostics 19/19. m13_pharmacy_web and m11_lab_web fail one test each in the copy only,
because `contracts/openapi` was not in it (unchanged files).

## 8a. Browser tests and harnesses for the drawn pages

`node --check` passes on every file below. None was run here: playwright-core is not installed locally (CI installs it) and agents do not run the synthetic stack.

| File | Replaces (for R11/R15) | Drives | Safety kept | CI workflow |
|---|---|---|---|---|
| `tests/drawn_browser_fixture.mjs` (new helper) | - | bundles the real drawn components, synthetic same-origin API, globals.css | - | used by the three below |
| `tests/pharmacy_drawn_dispense.browser.mjs` (new) | `m13_pharmacy_workspace.browser.mjs` | Queue, dispense drawer, second check, hand over | allergy shown; interaction must be reviewed (and recorded before release-request); retry after a lost reply reuses one Idempotency-Key; second check refused for the same person; controlled-drug witness required; save and reload; wrong role, wrong facility, signed out, module off refused; EN/FR; 375px; "Change medicine" opens substitution | `platform-ui-persistence.yml` |
| `tests/pharmacy_drawn_queue_context.browser.mjs` (new) | `m13_queue_context.browser.mjs` | dispense drawer across two prescriptions | drafts never move between prescriptions; late allergy/interaction reads never shown under another patient; a dispense list of another order is refused; over-quantity refused; 401/403/404/409 stop the flow; no ids in storage or URL | `platform-ui-persistence.yml` |
| `tests/lab_drawn_workspace.browser.mjs` (new) | `m11_lab_workspace_navigation.browser.mjs` | Samples, Results, side panel | two identity checks and label read-back at collection; retry keeps one command id; second person to receive and to validate; critical call needs the clinician and the read-back, uses CriticalAlert; correction of a released result; save and reload; refusals; EN/FR; 375px | `platform-ui-persistence.yml` |
| `tests/e2e_nav_drawn.cjs` (new) + `tests/e2e_nav_m13.cjs`, `tests/e2e_nav_m11.cjs` (rewritten as thin wrappers) | the old M13/M11 screen walk | every drawn sidebar page of R11 / R15 on the synthetic stack, signed in as `pharmacist` / `labtech` | sidebar, deep link, refresh, back/forward, locale, skip link, worklist to side panel, signed out 401, unsigned, `registrar` refused, 375px, no older screen and no "All work areas" | `nav-m13-browser.yml`, `nav-m11-browser.yml` |
| `tests/action_palette.browser.cjs` (rewritten lines) | its pharmacist / lab-technician entries | drawn queue "Take next prescription" and samples "Register sample" colours | - | none (npm script `test:synthetic:action-palette`) |

**Kept unchanged on purpose:** `m13_pharmacy_workspace.browser.mjs`, `m13_queue_context.browser.mjs`, `m11_lab_workspace_navigation.browser.mjs`,
`lab_expected_result_worklist.browser.mjs`, `shared_ux_states.browser.mjs`. They render PharmacyWorkbench, LabWorkbench or ExpectedResultWorklist directly,
and those components are still live for roles without a drawing (R12; R01-R04, R06, R13, R14, R16). Deleting them would drop coverage of live code.
`workspace_initial_language`, `shared_navigation_usability`, `workspace_recommendations`, `r05_triage_officer` do not sign in as R11/R15: unchanged.

**Small code fixes found while writing them:**
- The drawer body is keyed by prescription, so no state can carry over.
- After reserving, only a dispense whose `orderRef` is this prescription is acted on.
- Phones: the pharmacy page scrolls tables inside the page below 768px; the lab panel close button is 48px below 768px.
- `PharmacyFrame` carries `data-pharmacy-page` (and Stock requests `data-pharmacy-page="stockreq"`) for the harness.

## 9. Not proven

- Signed-in browser runs against the real API and PostgreSQL;
- save and reload;
- retry with no duplicate (the code keeps one command id per intent);
- wrong role or facility refused (server and route code only);
- English and French renders;
- desktop and phone screenshots;
- axe and keyboard checks of the new panels.

All of these need a build, which this task forbids.
