# Total replacement: cashier, billing officer, finance manager (13 Dec 2026)

Base: D:\Medicuria branch `claude/doctor-nurse-from-drawings` at d1d320cb2 (read only). Every file below is a full file at its repo path under
`C:\Users\Flex Network\AppData\Local\Temp\claude\s\338321833160\scratchpad\total-cashier\`. Nothing was built, committed or pushed.

STATUS: every drawn page, home and workflow of the three roles is now on the drawing's own CSS (cx.module.css) and wired to the real billing
(M19), insurance (M20) and stock office (M22) APIs. Not done: the notifications bell (see below), the mocked-data renders and METRICS.md.

## Copy-in order
1. `apps/web/app/globals.css` (one marked block: drawing colour tokens, light and dark).
2. `apps/web/components/billing-and-cashier/cx/` (new folder, 23 files): `cx.module.css`, `words.ts`, `words-fr-number.ts`, `icons.ts`, `data.tsx`, `Kit.tsx`,
   `Preview.tsx`, `Paper.tsx`, `CashierDesk.tsx`, `ReceiptsRefunds.tsx`, `MyShift.tsx`, `CheckDocument.tsx`, `PriceListPage.tsx`, `Reports.tsx`, `Help.tsx`,
   `Approvals.tsx`, `Accounts.tsx`, `Books.tsx`, `Setup.tsx`, `Insurance.tsx`, `InsuranceRoute.tsx`, `Stock.tsx`.
3. `apps/web/components/billing-and-cashier/Screens.tsx`, `DrawnInsights.tsx`, `DrawnPages.tsx` (deleted screens, marked comments).
4. `apps/web/components/billing-and-cashier/BillingWorkbench.tsx` (marked `total-cashier` blocks: imports, CX map of every tab, early return).
5. `apps/web/components/insurance/InsuranceWorkbench.tsx`, `PayersAndPlans.tsx` (marked wrapper: drawn jobs get the drawn page; old body renamed Old*).
6. `apps/web/components/dashboards/cashier/FinanceHomeParts.tsx` (home blocks on cx.module.css); DELETE `apps/web/components/dashboards/cashier/cashier-home.module.css`.
7. `tests/cx_pages.test.mjs` (new), `tests/finance_homes.test.mjs` (changed, see Tests).

## New tokens (globals.css, marked block; dark values in brackets)
`--border-drawn` #D9E0E7 [#253650] (the drawings' border: chips, quick tiles, greeting card), `--overlay-drawn` rgba(15,23,42,.55) [rgba(2,6,14,.66)],
`--paper-ink` #111111, `--paper-ink-soft` #333333, `--paper-edge` #9AA7B4, `--paper-watermark` rgba(180,35,24,.16). Every other drawing colour maps to an
existing token of the same value (list in the cx.module.css header, change 10). The chart palette stays the drawing's PALETTE (data colours, Kit.tsx and FinanceHomeParts.tsx).

## Copied drawing CSS (cx.module.css)
A. the `<CSH>` style block (drawing lines 3535-3612); B. the ledger period block (line 3436); C. the print preview block (lines 3356-3366);
D. from the base style: `.in`, `textarea.in`, `.pill` + tones, `#toast`. Selectors became module classes (`#cx-preview` -> `.cx-preview`, `#toast` -> `.toast`).
Only changes to copied values are listed in the file header (1-11; 11 = home links styled as the drawn buttons) and below under CONFLICTS.

## Screens: status, and nothing extra shown, and nothing extra shown
| Role(s) | Drawn page / workflow | Status | Nothing extra |
|---|---|---|---|
| Cashier, FM | Cashier desk: list, chips, KPIs, panel, Take payment (cash + change, mobile money/card number, Two ways), Take a deposit, Check a payment | Replaced (cx/CashierDesk.tsx) | Old consultation-fee queue, live alert banner, batch/manual payment forms, old head and strip not rendered. Drawn EXTRA added: New-since note (Mark seen), Discharge clearance (Bill and settle = folios/{id}/interim-bill), Other payment with the drawn "Direct payment (no invoice)" form (submit says "Not available yet: the server part is not built"), charts To collect by category / Who is waiting. Discount, Credit or exemption drawn but disabled (reason read by screen readers) |
| Cashier, FM | Receipts & refunds: list, receipt sheet, Ask for a refund, Pay back, Print copy / credit note / cash pay-out slip, print preview | Replaced (cx/ReceiptsRefunds.tsx, cx/Preview.tsx) | Old S05 + S06 screens not rendered; "Given back by" drawn disabled |
| Cashier, FM | My shift: open, hand over, count and close by notes and coins, earlier shifts, reprints, daily report period, two charts | Replaced (cx/MyShift.tsx) | Old S07 not rendered; "Deposit to bank" drawn disabled |
| Cashier | Check a document: number check, Genuine / Not found, camera or QR picture, recent documents | Replaced (cx/CheckDocument.tsx) | Old VerifyPanel not rendered for drawn jobs |
| all three | Price list: New item, Print list, list, panel (Change price, Retire, Second person: approve, Refuse), two charts | Replaced; old screen DELETED | — |
| all three | Reports: documents first, issued documents, charts and figures with each job's tabs | Replaced; old screen DELETED | Drawing's note "Charts include sample history..." not shown (would be false) |
| all three | Help | Replaced; old screen DELETED | — |
| FM | Approvals: discounts, refunds, deposit refunds; Decide (Approve / Refuse with note) | Replaced (cx/Approvals.tsx) | Old ApprovalsScreen not rendered for drawn jobs; the drawn row of shortcut counts (Shifts to close, Draft invoices, ...) omitted (CONFLICT 2) |

| Cashier, BO, FM | Homes (My work): welcome, three actions, four figures, quick actions, Next to pay, My shift, Alerts, Latest receipts, one chart (cashier); claims/to-do/charts (BO); decisions/closing the day/charts (FM) | Content as before (real reads, permission-gated), now drawn with cx.module.css (FinanceHomeParts); old home CSS DELETED | — |
| BO, FM | Patient accounts: Open account, Charge ward days, list, statement sheet, Add charge, Deposit (+receipt), Interim bill, Close; prints Statement/Interim bill/Discharge receipt/Charge request; KPIs, Folios and clearance (chips, Post +1 bed day), Credit or exemption, Verify funds; two charts | Replaced (cx/Accounts.tsx); also the old ?tab=folios route | Old S01 and PatientFoliosScreen not rendered for drawn jobs |
| BO | Charges: list (Captured/Posted/Reversed), panel Post / Discount / Reverse; Not yet invoiced; Could not be priced; two charts | Replaced (cx/Accounts.tsx) | Old S02 not rendered |
| BO, FM | Invoices: KPIs, list, invoice sheet, Allocate, Issue, Dispute, Resolve, Cancel, Print; Settle/release, Payers, Credit note drawn disabled; two charts | Replaced (cx/Accounts.tsx) | Old S03 not rendered |
| BO, FM | Cover & permission: tabs Patient cover / Prior permission, Register cover, Record eligibility, End cover, Eligibility history; New request, Mark submitted, Record decision, Expire/cancel; charts per tab | Replaced (cx/Insurance.tsx) on M20-S01..S03 | Old InsuranceWorkbench not rendered for drawn jobs |
| BO, FM | Claims: KPIs, New claim, steps, Prepare and check, Mark submitted, Record adjudication, Confirm, Record money, Appeal, Appeal outcome, Revise, Cancel, Write off (disabled); two charts | Replaced (cx/Insurance.tsx) on M20-S04..S06 | — |
| BO, FM | Insurers & rules: New insurer, activate / suspend / reactivate, Change rules, Rules by insurer + Add rule + Retire; two charts (no data: not kept) | Replaced on M20-S07 | Old PayersAndPlans not rendered |
| FM | Ledger: 8 tabs (General ledger, Trial balance with class chips, Journals with Manual entry, Chart of accounts with New account, Patients/insurers/suppliers, Cash & transfers, Months, Statements), prints; two charts | Replaced (cx/Books.tsx) | Old LedgerScreen not rendered |
| FM | Expenses: New bill, age KPIs, list, Approve (never own), Pay + voucher; two charts | Replaced (cx/Books.tsx) | Old ExpensesReconciliationScreen not rendered |
| FM | Bank reconciliation: New (with cleared entries), Enter statement/close; two charts | Replaced (cx/Books.tsx, ?view=reconciliation) | Aged balance sub-view of the old screen not shown (it is on Ledger > Patients) |
| FM | Billing setup: 8 drawn tabs, Propose new (service fields), Second person: approve, Refuse, Retire | Replaced (cx/Setup.tsx) | Old "Services charged automatically", "Receipt and invoice templates" cards and Module settings panel not shown (not drawn; templates are the drawn last tab) |
| all three | Stock requests: list by state, search, New request (opens the stock office's request screen) | Replaced (cx/Stock.tsx, M22 STOCK_REQUEST read); old screen DELETED | — |

### Not done
- Notifications bell: the shell's shared NotificationBell (real M37 inbox, all roles) is unchanged. The drawing's NOTIF layer needs M37 work planned
  by another session (scratchpad\notifications\PLAN.md); rebuilding a shell component used by every role is outside this replacement.
- Mocked-data renders at 1672x941 and 390x844 and METRICS.md: not done (needs a scratch client bundle; not run in this pass).

## Route table per role (/workforce/billing/billing-account?tab=..., insurance /workforce/insurance/...)
| Route | Cashier | Billing officer | Finance manager |
|---|---|---|---|
| (home) My work | drawn home | drawn home | drawn home |
| S04 cashier-payment | replaced by drawn screen | not reachable for this role | replaced by drawn screen |
| S05/S06 receipts, refunds | replaced by drawn screen | not reachable for this role | replaced by drawn screen |
| S07 shift | replaced by drawn screen | not reachable for this role | replaced by drawn screen |
| verify | replaced by drawn screen | not reachable for this role | replaced by drawn screen |
| S01 / folios | not reachable for this role | replaced by drawn screen | replaced by drawn screen |
| S02 charges | not reachable for this role | replaced by drawn screen | replaced by drawn screen |
| S03 invoices | not reachable for this role | replaced by drawn screen | replaced by drawn screen |
| prices, reports, help, stock-requests | replaced by drawn screen | replaced by drawn screen | replaced by drawn screen |
| approvals, ledger, expenses (+view=reconciliation), setup | not reachable for this role | not reachable for this role | replaced by drawn screen |
| M20-S01..S03 Cover & permission | replaced by drawn screen (cashier menu item) | replaced by drawn screen | replaced by drawn screen |
| M20-S04..S06 Claims, M20-S07 Insurers & rules | not reachable for this role | replaced by drawn screen | replaced by drawn screen |
Any billing tab reached by URL under a drawn sidebar renders its cx page (CX map covers every tab); the server still checks every permission.

## Deleted by owner order
- `PriceList` screen (Screens.tsx), `PriceInsight` (DrawnInsights.tsx), `ReportsScreen` + `Today`, `ByWay`, `Owed`, `NotInvoiced`, `Refunds`, `HelpScreen` (DrawnPages.tsx).
  These were reached only through the drawn menus (`DRAWN_ONLY` tabs), so no undrawn role loses them; their tabs now render the cx pages for everyone.
- Old features not on the drawn pages, no longer shown to these roles: consultation-fee arrival queue on the desk, new-payment alert banner,
  manual and batch payment forms of S04, old refund list layout (S06), "Load more" lists, the old CSV export of issued documents.
- Second pass: `StockRequestsScreen` (DrawnPages.tsx), `cashier-home.module.css`. For the drawn jobs only (still used by R27/R39/R53/R54/R61, kept in repo):
  S01, PatientFoliosScreen, S02, S03, LedgerScreen, ExpensesReconciliationScreen, Setup, InsuranceWorkbench body, PayersAndPlans body.

## What the deleted Price list, Reports and Help screens offered, and where it lives now
| Old feature | Now |
|---|---|
| Price list: list of tariff prices with search, state chips, paging | Price list page list (cx/PriceListPage.tsx) |
| Price list: propose a new price / change a price | New item and Change price forms (New item requires "Approved tariff reference", CONFLICT 9) |
| Price list: approve (second person) / retire | panel Second person: approve, Refuse, Retire |
| Price list: print the price list (PriceListPrint) | Print list (stored print) on the Price list page |
| Price list: price charts (PriceInsight) | the two drawn charts of the Price list page |
| Price list: pages of 12 | List paging of the Kit (12 a page, server paging) |
| Reports: Today figures, By way of paying, Owed, Not invoiced, Refunds charts | Reports page "Charts and figures" per job tab (cx/Reports.tsx) |
| Reports: document list with blank previews | Reports "Documents to preview and print" (DOCS, same list) |
| Reports: issued documents and reprints | Reports "Issued documents and reprints" |
| Reports: CSV export of issued documents | removed by owner order (not drawn; spreadsheet export drawn disabled) |
| Help: how-to topics | Help page (cx/Help.tsx), drawn topics |
| Stock requests: empty page with disabled New request | Stock requests page reading the stock office (cx/Stock.tsx) |

## Kept (shared with undrawn roles) with undrawn roles), not rendered for these three roles on the replaced tabs
S04, S05, S06, S07 (Screens.tsx), VerifyPanel, ApprovalsScreen, ConsultationFeeQueue, the workbench header/strip/banner: roles R27, R39, R53, R54, R61
reach the billing workbench without a drawn sidebar and still use them.

## CONFLICTS (drawing vs AGENTS.md section 5/6; the rule is kept)
1. Control sizes: chips 34 -> 44 (48 phone), search 38 -> 44, tabs, inputs 40 -> 44, panel Close 32 -> 44, preview controls 36 -> 44 (section 6).
2. Page actions that repeat the sidebar are omitted: Cashier desk head "My shift"; Approvals shortcut row (My shift, Invoices, Price list, Billing setup) (section 6).
3. Tabler icons drawn as their Lucide equivalents, one stroke width; icon sizes set for Lucide svgs (section 6).
4. App focus outline kept; the drawing's 1px focus override not copied (WCAG 2.2 AA).
5. z-index 200/9 -> layering tokens (one design system tokens).
6. Drawing-author notes not shown: "Supervisor and finance manager screens. Shown here so..." and "Charts include sample history..." (they describe the prototype; untrue in the product; never fake figures).
8. Button colours and font as shared tokens (button_consistency): #073656 -> var(--navy), #fff -> var(--surface); the drawn #D9E0E7 border is var(--border-drawn) (new token, same value; preview buttons keep the drawing's #64748B as var(--control-border)); Inter -> var(--font-ui).
7. Sample QR and sample figures on the receipt are not drawn; the receipt shows the stored, numbered server copy (section 5: verified records).
9. Price list New item: required field "Approved tariff reference" (the service needs a basis reference; never invented).
10. Prior permission New request: field "Expected cost" added (the service needs an estimate per service). Drawn fields the services do not keep
    (card number, cover end reason, courier slip, diagnosis, appeal text, insurer code/percent/days) are drawn disabled with "Not kept yet" read by screen readers.
11. "Refuse" on a proposed setup entry calls retire (the service's only step for a draft).

## Backends missing (drawn element stays drawn and disabled, reason read by screen readers, or shows "—")
Account-level discount request (service takes one charge); credit/exemption without limit and valid-until (or form fields for them);
refund "given back by"; bank deposit record; worklists/unpaid: emergency flag, MRN, source label, visit kind; payments list: patient and service category,
supervisor-checked flag; verification read: patient and a reprint route; tariff: category, unit, tax, insurers; debt list: age and visit kind;
insurance figures by state/insurer; blank paper previews for "NEW" documents; spreadsheet export of printed copies; staff name of refund requester
on deposit refunds; plus the earlier exact-pass list (scratchpad\exact-cashier\FILES.md).
Second pass: account kind of visit, charge department, payments needing a supervisor check (list flag), opening balance, entry reversal,
move money, month lock, aged balance print, cash book / count sheet / deposit slip / petty cash previews, ledger export, insurers/suppliers sub-ledgers,
insurer percent and claim days, claim write-off, direct payment (POST payments/manual), credit note (POST invoices/{id}/credit-note), allocation settle/release.

## Tests (overlay scratchpad\tc-overlay = git archive d1d320cb2 + packages + these files; junctions removed afterwards)
- `tsc --noEmit` (apps/web): clean.
- cx_pages 6/6, finance_homes 16/16, kit_accessibility 27/27, m05_note_rendering_security 4/4, m19_billing_frontend 26/26, m19_stored_print 2/2,
  m20_insurance_web 6/6, unified_workspace_home 11/11, unified_workspace_navigation 24/24, button_consistency 6/6 (run from a copy that decodes %20 in
  the path; the original cannot open "Flex Network" paths: environment).
- `finance_homes.test.mjs` changes: PriceInsight count; PriceList/ReportsScreen/HelpScreen/StockRequestsScreen must be absent from the bench;
  Price list pages-of-12 assertions removed (deleted screen); Reports order read from cx/Reports.tsx; home CSS check now reads cx.module.css and
  requires cashier-home.module.css to be gone; old Stock requests disabled-button assertion replaced by cx/Stock.tsx checks (M22 read, no localStorage).

## Not proven
No signed-in browser run, no real API/PostgreSQL run, no screenshots, no phone-width check, no METRICS.md, bell unchanged. M20 pages work only where
the M20 gate is configured; nothing here switches it on. A rendered page is not clinical, legal or production approval.
