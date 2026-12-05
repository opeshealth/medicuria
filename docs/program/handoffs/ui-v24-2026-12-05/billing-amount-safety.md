# Billing: typed amounts never assume a number of decimal places

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed. No service code changed.

## The real contract (read from the service)

- The billing service takes amounts only as whole numbers in the smallest currency unit. `services/operations-core/src/main/java/org/medicuria/operations/billing/Body.java:33-37` (`minor`) accepts a JSON integer from 0 to 1,000,000,000,000,000 and nothing else. There is no field for the amount as typed and none for decimal places, so the service cannot tell 5000 from 500000. The scale is decided entirely by the screen.
- Decimal places come from one place: the hospital's own currency list, table `m19_currencies.minor_digits` (0 to 4, `db/migration/V120__m19_config_ledger_foundation.sql:71`), created in Setup by one person (`BillingConfigService.java:58-61`) and approved by another. The screen reads it with `GET config/currencies` (`BillingConfigService.java:155-158`, permission `m19:read`); the rows carry `code`, `minor_digits`, `status`, and include unapproved DRAFT rows. No other billing read (accounts, invoices, payments, shifts, refunds, clearance) returns the decimal places; only the print documents do.
- The currency of each amount comes from the record: account, invoice, payment, charge or shift. For a new shift the cashier picks it from the approved list.
- What the service does check: amount paid not above the balance (`CashierService.java:122`), refund not above the payment (database trigger, `V123__m19_refunds_disputes_payer_allocations.sql:35-38`), discount below the charge (`BillingService.java:127`), credit limit not above the policy ceiling when the policy has one (`PaymentClearance.java:155`).

## Files changed

- `apps/web/lib/m19/amount.ts` (new): pure functions `decimalsFromCurrencyList`, `decimalsFor`, `toMinor`, `minorOrNull`, `amountProblem`. Digit strings only, no floating point, no rounding, no default.
- `apps/web/components/m19/ui.tsx`: the page frame now reads the currency list, records whether the read is loading, failed or done, and offers a re-read. New `useAmount` and `AmountField`. `Field` can show a hint and an error under the field. `Money` uses the same safe lookup.
- `apps/web/components/m19/Screens.tsx`: the seven typed amounts (credit limit, discount, amount to pay, cash received, refund, opening float, counted cash) use `useAmount` / `AmountField`. Every `digits[cur]??2` is gone. Notes added under fields. Request paths and bodies are unchanged.
- `apps/web/components/m19/BillingWorkbench.tsx`: the old silent loader (which ignored a failed read and turned a missing value into 0) is removed; the frame does the read.
- `apps/web/lib/m19/i18n.ts`: 22 new sentences in English and French.
- `tests/m19_billing_frontend.test.mjs`: 5 tests added (this file is already in the CI list, so no workflow change was needed).

## What changes for the cashier

- If the decimal places of the record's currency are not known, the amount field is disabled and says why, in the current language: no record or currency chosen yet; currency list still being read; currency list could not be read; or the currency is not in the approved list. The last two show a button "Read the currency list again". Nothing is sent in any of these cases.
- An amount with more decimal places than the currency allows is refused under the field ("XAF has no decimal places. Enter a whole amount…" or "… allows 2 decimal places at most. The amount was not rounded."). "5,000" in a currency with no decimals is refused; it is not read as 5000 or as 5.
- When the amount is accepted, a line under the field shows what will be recorded ("Will be recorded as 5,000 XAF"). The payment confirmation shows the same formatted amount instead of the raw text typed.
- Every form now says what is missing or wrong under the field: required fields, incomplete references, quantity range, source type rule, amount zero, amount above the balance, cash received below the amount, refund above the payment, and in Setup a wrong whole number or date. The rules themselves are the same as before.
- After a currency is approved or retired in Setup, the currency list is read again.

Small differences to know about:
- Decimal places of a DRAFT (not yet approved) currency are no longer used, for entry or display.
- The old limit of 12 digits before the decimal point is replaced by the service's own limit (1,000,000,000,000,000 smallest units).
- If a later re-read fails, decimal places already read stay in use (the service has no way to change the decimals of an existing currency).

## Tests

`node --test tests/m19_billing_frontend.test.mjs tests/m19_stored_print.test.mjs`: 18 pass, 0 fail (11 existing + 5 new + 2 stored print).
New tests cover: no-decimal currency (5000 stays 5000; "5000.00" and "5,000" refused); two, three and four decimals exact (0.29 gives 29); unknown decimals refused for every bad value and for DRAFT, missing, null and out-of-range rows, with the right message and retry flag; malformed text refused; large amounts exact up to the service limit and refused above it, with the limit checked against `Body.java`; source checks that no screen uses `??2`, `parseMajor` or `digits[…]`, that all seven amounts go through `useAmount`, that every request body is unchanged, and that each send is guarded.
Also run: `m29_facility_settings`, `navigation_contract_p03`, `ops_gated_wiring` pass. `unified_workspace_navigation` fails here for an unrelated reason (it needs `react`, and there are no node_modules).

## Server-side gaps (blockers; service not changed)

1. A wrong-scale amount cannot be rejected by the service at all. `Body.java:33-37` takes a bare integer; no request carries the typed amount or the decimal places the screen used, so the service has nothing to compare. A fix needs a contract change, for example the request also sends the decimal places it used and the service refuses when they differ from `m19_currencies.minor_digits`.
2. Amounts with no upper check, where a wrong scale would be stored as typed:
   - `CashierService.java:39` opening float (`openingFloatMinor`): no check.
   - `CashierService.java:75-77` counted cash (`countedCashMinor`): only asks for a variance reason.
   - `CashierService.java:127` cash received (`receivedMinor`): only "not less than the amount"; no upper check, so the change due could be wrong by 100 times.
   - `PaymentClearance.java:155` credit limit: checked only when the hospital policy has a ceiling.
3. `GET config/currencies` returns DRAFT rows together with approved ones (`BillingConfigService.java:155-158`); the screen now filters them out itself.
4. Records do not carry their decimal places; the screen depends on a second read succeeding. Returning `minorDigits` with each account, invoice, payment and shift would remove that dependency.

## Insurance (not changed)

The insurance service does not expose decimal places anywhere. A search of `services/insurance-core` (source and migrations) for decimal, scale, minor digits or fraction digits finds nothing; it holds only a 3-letter currency code (`InsuranceStore.java:93`) and whole-number totals. Hospital settings only check that the default currency is a real code (`FacilityProfileService.java:124`) and store no decimals. The only source in the system is the billing currency list.

## Not verified

- No build, no browser, no React tests. The global `tsc` was run on the changed files only to look for syntax errors (none); a real type check was not possible without node_modules.
- Browser tests that mount the billing page (`staff_workbench_navigation.browser.mjs`, `uiux_shared_contracts.browser.mjs`) were not run.
- The look of the hint and error lines and of the retry button, at any width, in either language.
- All new French sentences are drafts and need a read by a French-speaking member of the finance staff.
- Setup still takes unit price and credit ceiling in the smallest currency unit (label says so); not changed.
