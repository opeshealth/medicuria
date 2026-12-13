# Enable drawn controls: pharmacy (5-pharmacy.html) and laboratory (6-laboratory.html)
Base: origin/claude/drawn-pharmacy-lab. Full files at repo paths. Copy all over the base; no order dependency.

## Files
- apps/web/components/pharmacy/drawn/kit.tsx: `B` gains `todo` (button on; once used, shows NotSaved). NOT_SAVED + NotSaved exported. List chips without a count are on.
- apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx: 16 `off=` (not-yet) buttons become `todo`. Stock requests New request is on and shows the notice.
- apps/web/components/pharmacy/drawn/dispense.tsx: Ask the doctor, Put on hold, Patient instructions = `todo`; Second person and Reason-if-less selects on.
- apps/web/components/pharmacy/drawn/pharmacy-pages.module.css: `.notSaved` (token --muted).
- apps/web/components/lab/drawn/LabFlow.tsx: NotYet chips (Scan, Print worklist, Return to doctor) on with notice; Analyzer select on.
- apps/web/components/lab/LabDrawnPages.tsx: NotYet chips (catalog/team/settings Change, reports Export, timetable etc.) on with notice; request search on.
- lab-flow.module.css, lab-pages.module.css: `.notSaved`.

## Controls now on, "not connected" (notice: "Not connected to the hospital system yet: nothing was saved." / FR)
Pharmacy: Scan, Ask the doctor, Put on hold, Patient instructions, Daily dispensing report, Move between stores, Restock list (x2), Stock count (x2), Request from stores (x2), Controlled register, Stock movement report, Download, New request, counselling/allergy chips.
Lab: Scan, Print worklist, Return to doctor, settings/catalog Change, Export and the other NotYet chips, Analyzer select, request search.
## Kept off (real state or safety, not missing backend)
Busy states, first/last page, Start next when nothing waits, dispense safety block (allergy, no batch), label before hand-over, lab Act gates (call/receipt/verify need a selection), VERIFIED results locked.
## Real (unchanged wiring)
All existing API reads/commands of the base branch.

## Tests (overlay = git archive of base + these files; removed afterwards)
- tsc --noEmit apps/web: 0 errors.
- node --test tests/lab_drawn_pages.test.mjs tests/pharmacy_drawn_pages.test.mjs: 18/18 pass.
- Not run: browser screenshots, the *.browser.mjs harnesses.

## FAILURES against the drawing inventory (drawn, not built as drawn)
These drawn dialogs/pages open nothing yet; their buttons only show the notice: Daily dispensing report dialog, Move between stores dialog, Restock list dialog, Stock count page, Stock requests New request form, Controlled register. Old-UI removal for these roles was done on the base branch (see total-pharmacy-lab-FILES.md section 5); not re-audited here.

## Round 2 progress (build the failures)
- NEW apps/web/components/shared-drawn/StockRequestForm.tsx + stock-request-form.module.css: the drawn "New stock request" form (Choose items, category chip, item list says not connected, Request (0), Needed by, Priority, Reason, Submit to stock office, Save draft -> notice). Used by pharmacy Stock requests (New request) and the doctor's.
- NEW apps/web/components/pharmacy/drawn/papers.tsx: DocPreview (Daily dispensing report PH-R1, Restock list PH-RST with rows from the stock read, Controlled drugs register PH-R3; letterhead from the hospital profile, number line, tables, signature lines, Print, the drawing's own warning note for unbuilt papers), MoveBetweenStores dialog (drawing's note), StockCountPage (Back, Start a count + tag, blind-count line, count list with 5 chips, empty = not connected; Start a stock count form -> notice).
- PharmacyDrawnPages.tsx: Daily dispensing report, Restock list (x2), Controlled register, Move between stores and Stock count (x2) open the above.
- kit.tsx: the drawing's tag word is "to be built" (was "Not available yet").
- Lab LabFlow.tsx: the drawing's tag word is "new" (Scan, Print worklist, Analyzer only); Return to doctor has no tag; Analyzer options as drawn (Hematology analyzer, Biochemistry analyzer, Manual); Earlier results: tag removed, list says not connected.
