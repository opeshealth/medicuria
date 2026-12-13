# total-nurse-2: the nurse's pages from 3-nurse.html (13 Dec 2026)

Base: d1d320cb2 plus total-nurse. Every changed shared file has its edits in `<total-nurse-2>` blocks.

## Copy-in order (after total-nurse)
1. apps/web/app/globals.css: one `<total-nurse-2>` block with 7 tokens, after `--neutral-*`.
2. apps/web/components/nursing/NurseMyWorkParts.tsx: new file.
3. apps/web/components/nursing/NurseIdentityProfile.tsx: new file.
4. apps/web/components/nursing/nurse-stock.module.css and NurseStockRequests.tsx: new files.
5. apps/web/components/dashboards/nurse/NurseDashboard.tsx: the total-nurse version plus 2 marked blocks (the import, and the R06 My work block before `if(page==="home")`). The other agent's Inpatients block is untouched.
6. apps/web/app/workforce/clinical/[screenId]/page.tsx: the total-nurse version plus 2 marked blocks (dynamic imports; nurse routes for M01-S03, M31-S04/05/06 and M22-S03).
7. tests/nurse_total_replacement_2.test.mjs: new file.

role-nav.json and AppShell.tsx are not changed.

## Status per page
| Page | Status | Nothing extra shown |
|---|---|---|
| 1 My work | Done. For R06 only, the drawn home: the triage "Why" is the recorded arrival reason (Emergency stays shown), and "Latest activity" is the drawn Time / Patient / What table. R07 and R57 keep the old home. | The old activity paragraph is gone for R06. |
| 2 Patients M01-S03 | Done: NurseIdentityProfile. Top buttons Consent, Health record and Emergency access; head; two tabs; card "Patient identity profile (n)" with "Search patient or MRN" and View history; tools "n of t" with chips All, Verified and Active; Field / Value / Source / State / Action; "Showing a–b of n". | PatientIdentityPanel (edit, merge, attributes editor) is no longer shown to the nurse. |
| 3 Clinical documents | Done. M31-S04, S05 and S06 show only `ClinicalDocuments role="nurse"`. | The record and content workbenches, the signing panel and DocumentArchive are removed for the nurse. |
| 4 My workday | Already as drawn (earlier pass); checked against _inv 10. | Yes |
| 5 Incidents | Already as drawn; checked against _inv 13. | Yes |
| 6 Team & roster | Already as drawn; checked against _inv 14. | Yes |
| 7 Reports | Already as drawn, with Documents before the charts by owner decision (README; nurse_dashboard test). | Yes |
| 8 Help | Already as drawn: `HelpAndSafeNavigation role="nurse"` (5 topics, Still stuck?). | Yes |
| 9 Stock requests | Done: NurseStockRequests (list, New stock request, one request opened). | The OperationsWorkbench is no longer shown to the nurse on M22-S03. |

## CSS copied
- The `#ds-root .ds-*` rules from style-1-ds-css.css go into nurse-stock.module.css with the selectors renamed. The phone rules become `max-width:767px`.
- My work and the identity profile reuse the existing copies: nurse.module.css (cx-*), DrawnPage and DrawnMore (g4*).

## New tokens (globals.css)
| Token | Value |
|---|---|
| --ds-canvas | #F5F7F9 |
| --ds-text | #17212B |
| --ds-rule | #E5EAEF |
| --ds-pill-fg | #3D4B5C |
| --ds-warn-fg | #7A5200 |
| --ds-alert-fg | #8A1C13 |
| --ds-danger-line | #E3B4AF |

All other values reuse an existing token.

## CONFLICTS (AGENTS.md wins)
- The drawn cx-note alert on My work is CriticalAlert.
- Stock status tabs and buttons are 44px on desktop and 48px on phone (drawn 36px). Their focus outline is visible.
- Patient lists use table.list-rows.
- Full patient names are shown. The drawn "Marie T." is not used.
- The phone number is never shown in full: "On file", as drawn.
- Help: the drawn "extension 1204" is a hospital value with no setting yet, so it is not hardcoded. The general help-desk words are shown instead.
- Reports: Documents come first, by the owner's decision (overrides the drawing's order).

## Missing backends (drawn control kept, disabled, with a screen-reader reason)
- My work:
  - There is no service listing a shift's recorded activity, so Latest activity is empty and says why.
  - The Doctor's orders and Samples KPIs and ring slices stay pending. They belong to the other agent.
- Identity profile:
  - The ⋮ More per row: no per-detail action exists.
  - The service has no field-level source or verification. Source and State come from identityStatus and birthInformation.
- Clinical documents:
  - There is no cross-patient document list (a patient is picked first).
  - The 4 New buttons stay disabled (no nursing-note backend).
- Stock requests:
  - Draft, Picking, Part issued, Received and Rejected have no M22 state: their tabs are disabled.
  - Save draft is disabled.
  - The service holds one item per STOCK_REQUEST, so Submit makes one record per line.
  - Needed by and priority have no field, so they travel at the start of `description` as `neededBy=…;priority=…;`.
  - The department stores/requests backend (stock-web draft) is not in base.
- Incidents, Team and Reports: as in the earlier pass (Report incident, Messages, Print shift report and Export to Excel are disabled).

## Tests (overlay = d1d320cb2 + total-nurse + total-nurse-2)
- tsc --noEmit: exit 0.
- New test nurse_total_replacement_2 (4 tests): pass.
- nurse_*, m10_*, clinical_documents, unified_workspace_*, kit_accessibility and button_consistency: 126 pass, 9 fail. None of the failures involve my files:
  - ENOENT: deploy/, docs/ and services/ are not in the overlay, and button_consistency fails on the space in the path.
  - A CRLF regex in unified_workspace_navigation (AppShell.module.css).
  - Two failures in the other agent's tasks files: m10_nursing_web `!locked&&` 14 vs 13, and nurse_drawn_tasks "Cancel before Save".
- nurse_dashboard passes 25/25 (my first reorder of Reports was reverted to the owner's order).
- Not proven: browser screenshots, a signed-in run against the real API, and phone widths. Sub-agents do not build or run servers.
