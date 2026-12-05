# Revenue task screens against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed. Presentation and wording only: no request path, body, permission check, state rule, validation rule or amount calculation was changed.

## 1. Billing and cashier (M19) — finished

Files:
- `apps/web/lib/m19/i18n.ts`
- `apps/web/components/m19/ui.tsx`
- `apps/web/components/m19/Screens.tsx`
- `apps/web/components/m19/billing.module.css` (one block appended)
- `apps/web/app/workforce/revenue/billing/page.tsx` (browser tab title only)

What changed:
- Codes off the screen. The browser tab said "Revenue billing (M19)"; it now says "Billing and cashier". The page title is the catalogue name ("Billing and cashier" / "Facturation et caisse") under the group name ("Revenue" / "Recettes"). In Setup, the document list showed "P11", "P10", "DOC-M19-03" … and the label "Document (P11 = receipt, P10 = invoice)"; it now shows the document names in both languages. Account types, posting roles, payment types and yes/no were raw values ("PATIENT_RECEIVABLE", "true"); they now have plain names. The values saved are the same.
- Server refusals. The screen used to print the server code inside a sentence ("not allowed in the current state: stale version"). 42 known billing codes now have a plain sentence in English and French; any other code gives a general sentence without the code.
- Money. An amount whose currency has no approved number of decimal places was shown as if it had 2. It is now shown as stored, with the words "in the smallest currency unit", until the hospital's currency list is read. Amount fields (cash received, discount, refund, opening float, counted cash) now carry the currency in the label. Currency and decimals still come only from the billing account and the hospital's approved currency list; nothing is hardcoded.
- Dates (credit valid until, receipt issue time) use the hospital's date and time format instead of the raw stored text.
- Wording: the introduction no longer talks about "exact integer in minor currency units"; "maker-checker" is "two-person approval"; "No currency / charge code is approved yet" replaces "Not configured: currency" (which was English on the French screen). Setup field labels are plainer and the French ones have their accents. Five French spelling mistakes fixed.
- States: session expired now has a "Sign in again" link. A disputed invoice shows "Dispute open" instead of a flag sign. The Setup confirmation names the entry instead of showing its internal ID.
- Style: 8px corners on panels, notices and receipt; group name 14px (was 12px); table headings 14px; list rows wrap and have a separating line.

Kept for tests: `data-module-id="M19"`, `data-screen-id`, ids `m19-tab-*`, `m19-panel`, `m19-lang`, all `s0x-*`, `clr-*`, `su-*` ids, every dictionary key, `failure.code==="shift_currency_mismatch"`, `"conflict.shift_currency_mismatch"`, `body:{locale:lang}`, the stored-receipt iframe, native `<dialog>`, `role="tablist"`, `<BillingWorkbench initial={initial}/>`, all class names.

## 2. Insurance and claims (M20) — finished as far as wording and style go

Files:
- `apps/web/components/insurance/InsuranceWorkbench.tsx`
- `apps/web/components/insurance/PayerSettings.tsx`
- `apps/web/components/insurance/insurance.module.css` (one block appended)
- `apps/web/lib/insurance/settings.ts` (two label tables and two small functions appended)

What changed:
- Record states, eligibility decisions, payer outcomes and appeal outcomes were raw values (SUBMITTED, NOT_ELIGIBLE, OVERTURNED) in the table, the filter and every choice list. They now have plain names in both languages. Each option now carries its value explicitly, so the value sent is unchanged.
- Server refusals: the notice used to read "Action refused: independent checker required"; 34 known codes now have a plain sentence in both languages, others a general sentence. Success used to read "Server accepted the action. [SUBMITTED]"; it now reads "Saved. Status: Sent to payer". Payer settings said "OK"; it now says "Saved." / "Enregistré.".
- Labels: "UUID" is "ID" / "Identifiant"; "minor units", "estimatedMinor", "billing ledger", "endpoints" replaced by plain words. The staff-visible footer no longer quotes the internal issue number; the "not accepted for production" notice itself stays.
- Money: the insurance service sends whole numbers with a currency code and no number of decimal places, and hospital settings hold no decimal places either. The total is therefore shown as stored, with digit grouping, the currency code, and the column heading "Total (smallest currency unit)". Nothing is divided or converted.
- Dates in the eligibility history use the hospital's format.
- Payer and rule tables now scroll inside their own block on phones; "true/false" is Yes/No; the empty column heading is "Action".
- Style: every button was navy. The main action of each form stays navy; Refresh, row selection, Cancel, Mark expired, Revise, Suspend and Retire are outlined. 8px corners on panels; small technical text 14px (was 12px).
- "Loading / Chargement" is now one language at a time.

Kept for tests: all six screen ids, `data-module-id="M20"`, `data-screen-id`, "Français", `aria-current`, `aria-live`, `role="alert"`, `role="status"`, `window.confirm`, `aria-invalid`, "Demande d'autorisation au payeur", "Chargement", "Non accepté pour la production", `api<Row[]>("GET"`, `api<Row>("POST"`, `<PayerSettings lang={lang}`, "Payer settings", "Paramètres des payeurs", `expectedVersion`, the four payer routes, `payerRuleBody`.

## Tests run (source tests only) — all pass

`m19_billing_frontend` (11), `m19_stored_print` (2), `navigation_contract_p03` (9), `m20_insurance_web` (4), `ops_gated_wiring`, `issue71_module_gate_bff`, `m29_facility_settings`: 43 pass, 0 fail.

## Not verified

- No TypeScript check, no build, no browser. Changed files were re-read by hand only. Nothing was looked at on screen at 1440, 1024 or 375, in either language.
- Browser tests not run: `staff_workbench_navigation.browser.mjs`, `uiux_shared_contracts.browser.mjs`, `canonical_operations_workstations.browser.cjs`. React tests cannot run here (no node_modules).
- The v2.4 design file was not read for its M19 and M20 sections; the work follows the rule list in the task.
- All new French sentences (refusal messages, option names, labels) are drafts and need a read by a French-speaking member of the finance staff. The meaning of each refusal sentence was written from the code name, not from the service logic; someone who knows the billing and insurance services should check them.
- `ui.tsx` now calls the shared hospital-profile read (`useFacilityProfile`) for the date format. It is the same single read the rest of the page uses, but it is a new caller.

## Money items to decide (not guessed)

- Insurance: no number of decimal places is available from the insurance service or from hospital settings (`defaultCurrency` only). Amounts are shown and typed in the smallest unit. To show normal amounts, the service must send the decimals or the screen must read the billing currency list.
- Billing Setup: unit price and credit ceiling are typed in the smallest currency unit (label says so).

## Faults seen and not fixed

- `apps/web/components/m19/Screens.tsx:101, 160, 259, 326, 364` — typed amounts are converted with `digits[cur]??2`. If the currency list has not loaded or cannot be read, an amount typed for a currency with no decimals (for example 5000) would be sent as 100 times too much. This is a calculation rule, so it was left alone; it should refuse instead of assuming 2.
- `apps/web/components/m19/Screens.tsx:71, 166` — the patient is shown as the first 8 characters of an internal ID; `:376` the cashier likewise. No name is in the data; needs a lookup.
- `apps/web/components/m19/Screens.tsx:55-57` — opening an account means typing patient, encounter and triage IDs by hand. v2.4 expects a patient search.
- `apps/web/components/m19/Screens.tsx:170` — "Source type" is free text checked against a pattern; staff get no list and no message saying what is wrong (the button just stays disabled). The same silent disabled button applies to every billing form.
- `apps/web/components/m19/Screens.tsx:305` — the receipt frame uses inline style with a fixed 480px height.
- `apps/web/lib/m19/i18n.ts` — French tab names differ from the catalogue ("Saisie des prestations" against "Saisie des charges", and two others). Left as is; one of the two should be chosen.
- `apps/web/components/insurance/InsuranceWorkbench.tsx:237` — the row button and the "Selected record" line show internal IDs, and forms ask staff to paste IDs (patient, payer, coverage, eligibility check, encounter, authorizations). The workflow depends on it; replacing it needs pickers.
- `apps/web/components/insurance/InsuranceWorkbench.tsx:239` — patient shown as an ID fragment; the detail block is drawn by `components/StructuredRecord.tsx` (shared, not edited), which shows unknown field keys with spaces and "(minor units)" headings, and raw state values.
- `apps/web/components/insurance/InsuranceWorkbench.tsx:76-79` — the `invalid` flag of a field is never set, so a wrong field is not marked; one general message is shown at the bottom of the page, far from the form.
- `apps/web/components/insurance/InsuranceWorkbench.tsx:125` — confirmations use the browser's `window.confirm` (a test requires the word); v2.4 wants the in-page dialog.
- `apps/web/components/insurance/InsuranceWorkbench.tsx` — staff must paste 64-character SHA-256 values by hand; French mixes "appel" and "recours" for the same thing; screen names differ slightly from the catalogue.
- `apps/web/components/app-shell/RefusalState.tsx` (shared, not edited) — the error state has no retry button of its own; the insurance page keeps its Refresh button above it.
