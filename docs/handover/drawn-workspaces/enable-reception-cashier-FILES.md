# Enable cashier, billing officer, finance manager (owner order 14 Dec 2026): every drawn control on

Base: branch `claude/drawn-cashier-billing-finance` at 8c123cdf9 (read its docs/handover/drawn-workspaces/total-cashier-FILES.md first).
Full files at repo paths under this folder. Nothing built, committed or pushed.

## Copy-in order
1. `apps/web/components/billing-and-cashier/cx/words.ts` (one new word: the not-connected notice, EN key + FR)
2. `apps/web/components/billing-and-cashier/cx/Kit.tsx` (the one switch for all pages: `NOT_CONNECTED`, `missing()`, Btn, Form, Actions)
3. `apps/web/components/billing-and-cashier/cx/CashierDesk.tsx`, `cx/Preview.tsx`
4. `apps/web/components/dashboards/cashier/FinanceHomeParts.tsx`
(`cx/MyShift.tsx` copied unchanged: its Deposit to bank button is turned on by the Kit's Btn.)

## How the controls are turned on (Kit.tsx, one place for every cx page)
- `Btn` with `disabled`+`reason`: now an enabled button. Pressing it shows, in words, either the notice
  "Not connected to the hospital system yet: nothing was saved." / "Pas encore relié au système de l'hôpital : rien n'a été enregistré."
  (reason begins "Not available yet / Not recorded yet / Not kept yet / Pas encore"), or the reason itself (job permission, "You asked for
  it: another person decides", "You recorded it: another person must approve", "A different person counts and closes the shift").
  Nothing is called in either case. Exceptions that stay real stops: busy, and the list pager's "first page / last page".
- `Actions` (row of drawn workflow buttons): every button enabled. One with a form opens its form; one without a form shows its reason.
- `Form`: every field editable except fields read from the service ("Taken from the patient's cover", "Read from the visit"). A form whose
  action has no service runs fully on screen (required checks included) and its final submit shows the not-connected notice; a form refused
  by permission shows the permission reason on submit. Neither calls the server.
- Preview: Excel button on (not-connected notice); Language select on (the stored copy keeps its language).
- Homes: a hero action whose page is not open for the job is a button that says why.

## Controls now on (list)
Not connected (no service yet): Direct payment (no invoice) form (final "Record payment" shows the notice); Discount (whole bill); Credit or
exemption; Deposit to bank; Given back by; Settle/release allocation; Payers (split by percent); Credit note; Write off (claims); Ledger
Export, Insurers / Suppliers sub-ledgers, Aged balance print, cash book / count sheet / deposit slip / petty cash prints, month lock, opening
balance, reversal, move money (Books NOT_BUILT buttons); Reports Preview of blank papers, Reprint from list; all NOT_KEPT insurance fields
(card number, cover end reason, courier slip, diagnosis, appeal text, insurer code / percent / days); price list category and unit; account
kind of visit; draft due date; check evidence fields; preview Excel.
Real (APIs unchanged, still wired): payments, deposits, check a payment, interim bill / settle, receipts, refunds, shift open / hand over /
count / close, document check, price list propose / approve / refuse / retire, approvals, accounts, charges, invoices, M20 cover / prior
permission / claims / insurers, ledger, expenses, bank reconciliation, setup, stock requests.
Money rules kept: no edit path added; self-approval stays refused (button on, pressing it says "You asked for it: another person decides"
and nothing is sent; the server also refuses). Permission refusals are shown in words, never called.

## Drawn page inventory (MENU and ROLES of 1-cashier-billing-finance.html)
Cashier: My work, Cashier desk, Receipts & refunds, My shift, Check a document, Price list, Reports, Help: built.
Billing officer: My work, Patient accounts, Charges, Invoices, Price list, Cover & permission, Claims, Insurers & rules, Reports, Help: built.
Finance manager: My work, Approvals, Cover & permission, My shift, Receipts & refunds, Price list, Invoices, Claims, Insurers & rules, Ledger,
Expenses, Bank reconciliation, Reports, Billing setup, Help: built. Shared Stock requests page: built.
Old screens for these roles: not rendered (base FILES "Kept (shared with undrawn roles)" lists S04-S07, VerifyPanel, ApprovalsScreen etc.,
which render only for R27/R39/R53/R54/R61).
FAILURE (not built): the drawing's shared notifications layer (Notifications list, detail, Notification settings, bell preview). The shell's
real M37 NotificationBell stays on for every role; the drawn layer is shared by all 8 drawings and should be built once in the shell.

## Tests
Overlay (git archive 8c123cdf9 apps/web, packages, tests, registers, contracts, services/operations-core/src/main + these files; junctions removed):
- `tsc --noEmit` (apps/web): clean.
- cx_pages 6/6, m19_billing_frontend 26/26, m20_insurance_web 6/6, kit_accessibility 27/27.
- finance_homes 14/16: the 2 failures are in assertions on files not changed here (CRLF in the archived Screens.tsx breaks a `\n` regex;
  the base archive still holds cashier-home.module.css, which the base FILES says to delete). button_consistency cannot open the
  "Flex Network" path (environment, as in the base FILES).
Not proven: no signed-in browser run, screenshots, phone width, real API/PostgreSQL run.

## Drawing text diff (owner, 14 Dec: every string, icon, tab, field)
`MISSING-STRINGS.txt` here: automatic diff of every quoted/visible string in 1-cashier-billing-finance.html against apps/web
(4526 strings, 2342 not found). NOT RESOLVED in this pass: the drawing file embeds the shared layers of all roles (doctor NAV, nurse,
notifications, stock) and sample records/figures; those samples must not be shown as real records. A per-role, per-page scoped diff and the
fixes are still to do: mark as FAILURE until done. Icons and tabs were not diffed.
