# Stock office: every drawn control on (7-stock-office.html), 14 Dec 2026

Base: branch `claude/drawn-stock-office-imaging` (bce503a8e). Mirror root = this folder; paths relative to `D:\Medicuria`.
This folder holds the full stock files of that branch (76 files) with the changes below; copy the whole `apps/` tree over the branch.
The shared kit `apps/web/components/drawn-work/*` is included unchanged (imaging owns it; nothing edited there).

## Copy-in order
1. Apply branch `claude/drawn-stock-office-imaging` stock parts as described in its `docs/handover/drawn-workspaces/exact-stock-imaging-FILES.md`.
2. Copy over, from this folder:
   - NEW `apps/web/components/stock-office/StockForms.tsx` (form engine: drawn right drawer #veil/#box/.cx-form, field checks from the drawing, toast, document preview with Print / Export CSV / Close).
   - NEW `apps/web/components/stock-office/stock-forms.module.css` (copied from the drawing's CSS, tokens only: --overlay-drawn, --border-drawn, --drawn-ink, --navy, --surface, --danger, --warning-bg, z-index tokens).
   - NEW `apps/web/components/stock-office/StockHeadActions.tsx` (every page's drawn head buttons).
   - CHANGED `apps/web/components/stock-office/StockOfficePages.tsx` (spec pages: own enabled body instead of the kit's SpecPage; Scan works; home Take next / Find / Resume on; "Today this work is done on" link to old screens removed).
   - CHANGED `apps/web/components/stock-office/StockLivePages.tsx` (head buttons on, filters on, old-screen footer link removed).
   - CHANGED `apps/web/components/stores/StockRequestQueue.tsx` (Category filter on, "Urgent issue without a request" opens its drawn form).
   - CHANGED `apps/web/components/stores/StockApprovalQueue.tsx` (wording only).
   - CHANGED `apps/web/components/stock-requests/StockRequestForm.tsx` (drawn "Add a kit" and "Add items below par" added and on).

## Controls now on
Real (API kept): Request queue, Picking queue, Approval queue (stock requests), My requests, Deliveries to confirm, request record steps (approve, reject, pick, issue, undo pick, cancel, confirm receipt, head approval), New request send / save as draft; Reorder, Batches and expiry, Adjustments, Stock counts lists (M22 reads); home To pick / To issue / Request and Picking tabs.

Not connected (flow runs on screen; final button shows "Not connected to the hospital system yet: nothing was saved." / "Pas encore relié au système de l’hôpital : rien n’a été enregistré."):
- Forms: New transfer, Return stock, New record (loan/consignment), New item, Add bin, Record temperature, New kit, Return to supplier, New supplier, Receive donation, Plan a count, New adjustment, Start a recall -> Recall batch (two steps), New disposal, Report a product, Record inspection, Prepare for sign-off (8 reconciliation pages), Create requisition for all, New requisition, Add category (supplier categories), Close month, Sign the close, Change rules, Add category, Add subcategory, Add store, Add bin (settings), Enter supplier invoice, New contract, Set budget, Urgent issue without a request, Find (home), Add a kit, Add items below par.
- Previews (Print, Export CSV of the drawn columns, Close; no rows): Report (8 reconciliation pages), Expiry list, Supplier list, Reorder list, Finance posting preview.
- Home: Take next with nothing waiting (toast "Nothing waiting"), Resume (toast "Nothing to resume yet").
- Scan: barcode box and Open button.
- Every chip, search box, Category/Store/Department/... select and From/To date filter on every spec page; Reports tabs.
- Lists from hospital records inside forms (items, batches, stores, suppliers, departments, staff, categories) show "List not connected yet"; no sample names.
- Drawing checks kept on screen: quantity >= 1, min <= max, temperature range, end date after start, donation expiry/shelf life, loan date after today, tick-the-check, at least 1 quotation.

## Drawn but NOT reachable (failures, need rows from a backend)
Row/record steps of spec pages cannot open because no rows exist: Accept (transfer), Inspect (return), Edit item / Set store levels / Opening balance, Quarantine / Release / Recall / Send to disposal / Return to supplier (batch), Report what is left, Count / Set par / Stock card (ward par), Change keeper / Move bin, Kit line / Request this kit, Approve/Reject PR, Add quotation / Choose, Approve order / Reject / Mark sent / Receive goods / Cancel order, Inspection passed/failed, Match, Record credit note, Suspend/Qualify/Approve supplier/Edit details/Add document/Enter statement total, Extend/End contract, Change budget, Approve/Reject/Close enquiry (adjustment; real rows link to the existing M22-S05 screen), Enter counted quantities/Approve difference/Ask for recount, Approve/Record destruction, Approve/Record return (loan), Record report/Close with decision (complaint), Sign off / Record reason (reconciliations), supplier category Edit/Retire/Restore, Balance check, Regularise. Detail pages (Item, Batch, PR, Quote, PO, GRN, Supplier, Count, Loan, Complaint) are not built.
Homes for Stores manager, Auditor/approver, Department requester: no job (see branch CONFLICTS).
Old screens still linked: live-list row "Open" (Reorder/Batches/Adjustments/Counts) opens the existing M22 screen, because that is where the real decision API is wired.

## Jobs that should see it
R29 storekeeper (M22 stores pages), R28 procurement officer (M21 procurement pages), department staff (R01 doctor, R06 nurse etc.) only Stock requests; a stores manager / stores auditor job would need to be created by the owner. No new role was added.

## Medicines
Unchanged: M22 refuses medicines; forms list only "not connected" item lists; drawn words "Controlled register" kept, no medicine data.

## Tests
See bottom.
- Overlay (branch bce503a8e + this folder): `tsc --noEmit -p apps/web/tsconfig.json` 0 errors.
- node --test office_dashboards, unified_workspace_home, no_coded_addresses, pharmacy_stock_pages, m22_stock_class_parity: 46 pass, 5 fail. All 5 failures are reception or M01 home tests (reception arrivals page, M01 home), none touch stock; they come from the base branch, not this change.
- Not proven: no browser render, screenshots, phone width or axe run; French needs a native review.

## Round 2 (record pages and row steps)
- NEW `apps/web/components/stock-office/StockRecords.tsx` + route `apps/web/app/workforce/stores/records/[kind]/page.tsx` (`/workforce/stores/records/<item|batch|purchase-requisition|quotation|purchase-order|goods-received|supplier|stock-count|adjustment|loan|complaint>?id=`). Each page has its back link, the drawn head buttons, tiles, step line and cards. Fields show "Not connected yet".
- REAL: adjustment Approve/Reject -> POST M22/stores/adjustments/{id}/decision; stock count Approve difference/Ask for recount -> POST integrations/M22/stock-counts/{id}/review (same calls as StoresControlPanel, with the intent and CSRF headers). Live list rows (Reorder, Batches and expiry, Adjustments, Stock counts) now open these drawn record pages, so no old screen is linked from the stock office.
- StockForms.tsx: 58 more row and record step forms (the drawing's ACTS), plus a `submit` hook for real decisions.
- StockHeadActions.tsx: `STOCK_ROW` + `exampleRow`. An empty list shows one drawn row ("Not connected yet" cells) carrying the drawn row buttons or the Open link to the record page, so every step can be reached.
- tsc on the overlay: 0 errors.
- TEXT-GAPS.txt: ~1,150 quoted capitalised strings from the drawing script that are not in these files. Most are sample data (names, places, items), other roles' notifications, bilingual print-document labels, check messages and toasts. These are NOT yet built: the print documents (issue note, GRN, PO, count sheet as drawn paper), the drawn notification panel, the per-check error wording beyond the main checks, and the icon-for-icon pass against Tabler. This is an open failure against the owner's "every string" order.
