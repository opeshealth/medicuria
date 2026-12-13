# Stock office and imaging, exactly as drawn: files to copy in

Mirror root: this folder. Every path is relative to `D:\Medicuria`. Base: branch `claude/doctor-nurse-from-drawings` (e698399c1). Line endings match the repo file (CRLF kept for AppShell.tsx, ModuleHome.tsx, ImagingWorkbench.tsx, the operations proxy route).
Drawings: `D:\Medicuria-drawings\7-stock-office.html`, `8-imaging.html`, and the shared department "Stock requests" page in files 1-6.

## Copy-in order

1. Prerequisite drafts (not in this folder):
   - `scratchpad\stock-backend\` (M22 stock requests service, migration, contract `contracts/openapi/medicuria-operations-m22-stock-requests-v1.json`). Without it the request pages show "Not available yet".
   - `scratchpad\imaging-critical\` (critical-findings backend, `critical-alerts` route, proxy-policy, messages, imaging.module.css). Without it the Critical findings page shows "could not be read" and the home has no critical banner; everything else works.
     Do NOT copy its `AppShell.tsx` and `DoctorDashboard.tsx` over the branch: they predate the drawn sidebars. Merge their hunks by hand (imaging alerts in the critical badge; M12-S01 `?alert=` link).
     Its `ImagingWorkbench.tsx` is replaced by the one here (step 2).
2. This folder, any order:
   - New shared kit: `apps/web/components/drawn-work/DrawnWork.tsx`, `drawn-work.module.css` (flat, 1px borders, tokens of globals.css only).
   - Imaging: `apps/web/components/imaging-drawn/{ImagingDrawnPages.tsx,ImagingPageRoute.tsx,imaging-drawn-text.ts}`, 26 pages `apps/web/app/workforce/radiology/<page>/page.tsx`.
   - `apps/web/components/imaging/ImagingWorkbench.tsx` = imaging-critical's version plus two changes: `export const carry` (was module-local, so a drawn queue button opens a step screen with its order) and its two `<FormActions>` calls fixed to the kit's props (`primary`, `icon`, `primaryClassName`, `busy`): they did not compile.
   - Stock office: `apps/web/components/stock-office/{StockOfficePages.tsx,StockLivePages.tsx,StockPageRoute.tsx,stock-office-text.ts}`, `apps/web/components/stores/{StockRequestQueue.tsx (rewritten),StockApprovalQueue.tsx (new),StockRequestRecord.tsx}`, 40 pages under `apps/web/app/workforce/stores/<page>/` and 11 under `apps/web/app/workforce/procurement/<page>/`.
   - Department stock requests (stock-web draft, adjusted): `apps/web/app/workforce/stock-requests/**`, `apps/web/app/workforce/stores/requests/**`, `apps/web/components/stock-requests/*`, `apps/web/lib/stock-requests/*`.
3. Shared files (full copies of the branch file with only these blocks changed):
   - `apps/web/components/app-shell/AppShell.tsx`: (a) lucide import line: 45 icons added (Image as ImageIcon, Route as RouteIcon); (b) `DRAWN_ICONS`: one comment line and 52 names appended. Nothing else.
   - `apps/web/components/app-shell/ModuleHome.tsx`: two imports (ImagingHome, StockOfficeHome); the `roleHome` expression: `stockHome` (office area M22 or M21) renders `StockOfficeHome` before `OfficeDashboard`; `diagnostics==="imaging"` renders `ImagingHome` before `DiagnosticsDashboard`. M23 and every other area unchanged.
   - `apps/web/lib/app-shell/role-nav.json` (same `indent=1` format, so the diff is only these): `drawn.R29` (storekeeper), `drawn.R28` (procurement officer), `drawn.R18` (radiographer), `drawn.R17` (sonographer), `drawn.R19` (radiologist), `drawn["JOB-RADIOLOGIST-2"]` (head of imaging) added; `drawn.R01.after` and `drawn.R06.after` now open `/workforce/stock-requests` (href, no area) instead of `M22-S03`; `drawn._note` extended; `permissions` gains `/workforce/stock-requests` [operations, m22:request], `/workforce/stores/request-queue` and `/workforce/stores/picking-queue` [operations, m22:read], `/workforce/stores/approval-queue` [operations, m22:approve]. Then run `node tools/build_job_menus.mjs` if job-nav.json must follow.
   - `apps/web/app/api/operations/proxy/[...segments]/route.ts`: the M22 stock-request block from stock-web/FILES.md inserted before `// ===== proxy slot M22 end =====`. Nothing else.
4. Replace four tests (updated for the new homes, link and request pages): `tests/office_dashboards.test.mjs`, `tests/unified_workspace_home.test.mjs` (storekeeper/procurement open `data-stock-home`, radiographer and head open `data-imaging-home`), `tests/doctor_home_drawing.test.mjs` (Stock requests now `href:/workforce/stock-requests`), `tests/no_coded_addresses.test.mjs` (REQ-number pages refuse anything else via `requestNoParam`).
5. Add `tests/stock_requests_i18n.test.mjs` from `scratchpad\stock-tests` and the acceptance fragment (`registers/acceptance/modules/stores.json`, radiology acceptance file) in the same PR.

## Imaging pages (8-imaging.html)

Data: M12 worklists `requests`, `screening`, `acquisition`, `verification`, and `critical-alerts?state=all` (imaging-critical). Status words are read from the service's states: cancelled = Cancelled; REQUESTED + PENDING_REVIEW = Review; REQUESTED otherwise = To schedule; SCHEDULED = Scheduled; ACQUIRED = To report; REPORTED = To verify; VERIFIED = Verified. Priority STAT = Emergency, ASAP/URGENT = Urgent, ROUTINE = Routine. Each step button opens the existing M12 screen with the order carried; the service re-authorises.

| Page | Result |
|---|---|
| My work (home, per role) | Matches: welcome, Take next / Attend next, Find, Resume, critical banner, tiles, My work queue + First in line, Today's orders by stage, Orders by modality. Differences: Latest activity is the drawn card with "Not available yet" (no activity list); Request queue tile shows "—". Resume is disabled (no resume store). |
| Request queue | Drawn tabs, columns, side panel; empty with "Not available yet: vetting" (no vetting step). |
| Screening review | Matches, from `worklists/screening`; action Review screening -> M12-S02. |
| Arrival queue | To schedule / Expected from requests; Arrived tab has no count and says "no arrival step yet". Check in button shown, disabled. |
| Scanning queue | Matches, from `worklists/acquisition`; Record scan -> M12-S04 with the order carried. |
| Reporting queue | Matches, ACQUIRED orders; "My drafts" tab has no count (list does not mark drafts). Write report / Measure and draft -> M12-S06. |
| Verification queue | Matches, from `worklists/verification` joined to requests; Amendments = kind AMENDMENT. Verify -> M12-S07. |
| Critical findings | Matches, from critical-alerts: Not communicated (open, no REACHED attempt), Waiting acknowledgement (open, reached), Acknowledged. Record call -> M12-S01?alert=. |
| Results to release | VERIFIED orders; payment tabs have no count; Release disabled (no release step). |
| Studies and images | Matches columns; Images column "—" (no image count in the list). |
| Schedule | Room-by-time grid: drawn place, empty "Not available yet". "Waiting to be scheduled" is real; "Booked slots by machine" empty line. |
| New order | Matches: How orders arrive text, Register an order -> M12-S02. |
| Patients | Matches; Cover "—", Insured tab no count (payment not read). |
| Registers | Examination register real (from requests); the other registers in the select show "not built yet". Print disabled. |
| Reports | Tiles Orders / Scans done / Verified or released real, Rejects "—"; Documents rows with Preview disabled; Activity charts real, other tabs "not built yet". |
| Help | Matches (The chain, Not built in the platform yet). |
| Radiation dose log, Repeat and reject, Rooms and machines, Maintenance and QC, Staff dose badges, Contrast and consumables, Payment and cover, Tariffs, Approvals, Audit trail, Settings | Drawn head, buttons (disabled), chips (no counts), columns and cards, one "Not available yet" line naming the missing backend. Drawn sample rows not shown. |
| Ordering doctor (preview) | Not built into the doctor sidebar: the doctor's drawn sidebar is the doctor drawing's, and it has no imaging items. |

## Stock office pages (7-stock-office.html)

| Page | Result |
|---|---|
| My work: storekeeper (M22 home) | Matches layout. Real: To pick, To issue, Request queue and Picking queue tabs and rows. "—"/not-available: Deliveries due, Low stock, Expiring, Receiving/Return/Transfer/Count queues, Alerts, Stock value by category, Issued to departments, Latest activity. |
| My work: procurement officer (M21 home) | Matches layout; every figure "—" and every queue "Not available yet" (no buying queue reads). |
| My work: stores manager, auditor/approver, department requester | Not built: no job maps to them (see CONFLICTS). |
| Request queue | Matches: chips with counts, search, Category/Department/From/To, "n of m", Urgent and Back-order pills, worded action, numbered pages, "Urgent issue without a request" (disabled). Differences: Category select disabled (requests carry no category); Department shows the unit code (summary has no unit name); Part received chip has no count (no server state); Draft is always 0 for the office (the service never shows drafts to it). |
| Picking queue | Matches; Waiting column "—" (no approval time in the summary). |
| Approval queue | Requests are real (SUBMITTED). Purchase requisition, Adjustment, Stock count, Disposal chips have no count and say "Not available yet". Value "—". |
| My requests, Deliveries to confirm | Built (scope=mine) at /workforce/stores/my-requests and /deliveries-to-confirm; on no sidebar (no requester job). |
| New request | The department form (/workforce/stock-requests/new). The drawn kit and below-par buttons are not there (no kits, no par levels). |
| Reorder, Batches and expiry, Adjustments, Stock counts | Live from the existing M22 reads (`reports/reorder`, `reports/expiry`, `adjustments`, `stock-counts`). Chips the read does not cover have no count; On order, Suggested, Value at risk, Held are "—"; second lists ("Controlled medicines") show "Not available yet". Link to the existing screen under the list. |
| Items, Receiving queue, Transfers, Returns, Suppliers, Purchase requisitions, Purchase orders, Quotations, Invoice matching, Three-way match | Drawn page with "Not available yet: this list is not connected yet" and a link "Today this work is done on: <existing screen>". |
| Scan | Drawn head and box, disabled (no barcode lookup). Sample barcode table not shown (sample data). |
| Help | "Your day" as drawn (storekeeper text for every role). |
| Every other drawn page (Issue notes, Ward par levels, Loans and consignment, Stores and bins, Cold chain, Kits, Supplier returns, Donations, Recall and quarantine, Disposal, Quality complaints, Store inspections, Count/Issued vs received/Controlled register/Batch trace/Ward consumption/Supplier statements/Stock and accounts reconciliations, Reports, Supplier categories, Stock ledger, Period close, Settings, Contracts, Budgets, Audit trail) | Drawn head, buttons (disabled), tiles "—", chips without counts, filters (disabled), columns, cards; one "Not available yet" line. Sample names (people, kits, stores, item categories) left out because they are data. Disposal's drawn title is "Record not found" (drawing fault): the menu word "Disposal" is used. Budgets line drops "Year 2026." (a data value). |
| Department "Stock requests" (files 1-6) | Matches tabs, search, columns, empty sentence, form, detail and print; pages are now numbered. Difference: Items shows "n items", not "first item and n more" (summary has no first item). |

## CONFLICTS (kept as drawn elsewhere, listed here)
1. No job for Stores manager, Imaging reception, Department requester or a stores Auditor/approver: their drawn menus and homes exist in the drawings but cannot be attached. Attaching the auditor menu to R42 or the approver to R38 would replace those jobs' wider sidebars, so it was not done.
2. AGENTS §1/§4 and the owner's 12-13 decision: M22 refuses medicines. The drawing shows "Controlled medicines", "Controlled register" and medicine items in the stock office; the pages keep the drawn words but no medicine data can appear.
3. Help "Assumptions in this drawing" (medicines held by the stock office; sample data) is a drawing note and contradicts point 2: not copied.
4. Lab has its own drawn Stock requests page (/workforce/laboratory/stock-requests, from the lab drawing); it was left alone. R08 and R11 drawn sidebars have no Stock requests item, so none was added.
5. Imaging Release and Check in steps: drawn as working buttons; no service records them, so they are shown disabled with the reason.

## Backends missing (for the tracker)
Imaging: vetting (accept with protocol / return to doctor); arrival and identity check; release to doctor and patient; room-and-machine schedule; rooms and machines register; maintenance work orders and QC; staff dose badges; dose log list (values exist per acquisition); repeat and reject log; imaging room stock; payment and cover read; tariff read; imaging approvals list; imaging audit list; activity feed; draft marker on reporting worklist; image count per study.
Stock: request summary needs first item title, unit name, item category, approval time, "short receipt" flag; approval lists for purchase requisitions, adjustments, counts, disposals; barcode/batch lookup; issue note list; par levels; transfers between stores; loans/consignment; stores and bins register; cold-chain log; kits; supplier returns with credit; donations; recalls; disposal workflow; quality complaints; store inspections; all reconciliations; stock value and charts; stock ledger list; period close; budgets; supplier categories; buying queues for the procurement home; stores audit view; stock alerts.

## Checks
Overlay: branch e698399c1 exported with `git archive` into scratchpad\esi-overlay (node_modules linked read-only), plus imaging-critical web files (proxy-policy, imaging proxy route, messages, imaging.module.css, contract), the stock-requests contract, and this folder.
- `tsc --noEmit -p apps/web/tsconfig.json`: 0 errors (first run found 2, both in imaging-critical's ImagingWorkbench FormActions; fixed here).
- Pass: office_dashboards 20/20, unified_workspace_home 11/11, unified_workspace_navigation 21/21, doctor_home_drawing 4/4, no_coded_addresses 10/10, no_internal_codes_in_ui 4/4, role_menu_grants 6/6, job_menus 5/5, ops_proxy_route_execution 8/8, ops_proxy_extension_slots 3/3, m12_imaging_web 11/11, dashboards_diagnostics 18/18, lab_drawn_pages 8/8, app_shell_web 11/11, hidden_ui_reachability 5/5, navigation_contract_p03 9/9, role_dashboards 17/17, issue71_module_gate_bff 4/4.
- kit_accessibility 26/27: the one failure is `components/dashboards/doctor/drawn-more.module.css .chip`, a branch file not touched here (my chips/tabs were raised to 44px, pager to the 32px row size).
- screen_server_route_parity 2/7: fails on the overlay path (space in the folder name, `scandir ...Flex%20Network`); not a code result. Run it in CI.
- stock_requests_i18n (stock-tests draft) 1/5: that draft was written before the code; it reads the first {en,fr} export (10 status labels), checks job-nav.json for a Stock requests link (needs `node tools/build_job_menus.mjs`) and needs the stock-backend settings register. It must be adapted to labels.ts before it is wired.

Not proven: nothing was built or rendered in a browser (no screenshots, no live API, no phone-width check, no axe run). French follows the imaging glossary (scratchpad\imaging\FRENCH.md) and plain hospital French; a native review is still due.
