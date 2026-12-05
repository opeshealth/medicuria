# Support-service task screens against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed. Presentation and wording only: no request, permission check, state rule, validation rule or data sent was changed.

## 1. Mortuary (M27) — finished

Files:
- `apps/web/components/MortuaryWorkbench.tsx`
- `apps/web/app/workforce/mortuary/mortuary.module.css`

What changed:
- No screen or module codes on screen any more. "Intake is available only on M27-S02" is now "New arrivals are recorded on this screen:" followed by a link named "Mortuary intake" / "Admission au service mortuaire" (name read from `apps/web/lib/mortuary-screen-catalog.json`). The six release-blocked messages and the dual-check hint said "M01"; they now say "patient register" / "registre des patients". The print preview heading no longer starts with "P17".
- French screen no longer shows English: every field hint has a French text, the "Validated reference" placeholder is gone, the register's accessible name is translated, case states, custody events, hold reasons, approval stages and audit actions go through the shared code labels.
- Action headings and submit buttons use plain names ("Confirm identity", "Record storage", "Record custody transfer", "Record release review", "Authorize release", "Confirm handover") instead of raw codes such as "REVIEW RELEASE" and "Submit authorized review release". The codes sent to the server are the same.
- Validation messages are plain and name the field ("Fill in “Receiving staff ID”.", "… is not in the expected format.") in both languages, instead of "required receivingStaffId". Network and unreadable-answer errors have plain text in both languages. The first load error is shown in the current language.
- Labels say "ID" instead of "UUID"; the witness field now shows the same format example as the other staff ID fields.
- "Access not available" (server unreachable case only) has a "Try again" button. It calls the same read as the existing Refresh button.
- Style: 8px corners on panels, action block and sample record (were 12px); selected case uses a 1px border with a thicker left edge (was 2px all round, which moved the text); secondary buttons 44px minimum.

Kept for tests: `data-module-id`, `data-screen-id`, `id="mortuary-workstation"`, all screen ids and action codes in the source, "Case register", "Choose a record", "Record independently verified intake", "Verified hospital sign-in required", "Access not available", "Legal release holds", "Release dual-check status", "Decedent", "Received", "Identification: pending", "Not released", "SAMPLE ONLY - not an issued or signed document", "Print sample preview", the `code:{en:` shape of the six identity messages, `message(err,language)`, `role="alert"`, the `print-marked` + `PrintMark` order, and the stylesheet's `@media(max-width:640px)`, `:focus-visible`, `.record{`, `.watermark{`, print rule and no shadows.

## 2. Procurement (M21), stores (M22), assets and facilities (M23), transport (M25)

These four share one workbench (`apps/web/components/OperationsWorkbench.tsx`) and one stylesheet; their panels (`ProcurementPanel.tsx`, `ProcurementExtPanel.tsx`, `ProcurementGovernancePanel.tsx`, `StoresControlPanel.tsx`, `maintenance/*.tsx`, `transport/*.tsx`) only use that stylesheet's classes. No component file of these four families needed an edit: I found no module or screen code in their visible text, every table is already inside a scrolling block, labels are above fields, and text is already in both languages.

Files:
- `apps/web/app/workforce/operations/operations.module.css` (one block appended at the end)
- `apps/web/lib/ops-lang/i18n.ts` and `docs/certification/FRENCH_REVIEW_QUEUE.json` (kept in step, as the parity test requires)

What changed:
- Style (applies to all four, and to the other screens that use this workbench: settings, documents, notifications): 8px corners on panels and the sign-in block (were 12px); selected record 1px border with thicker left edge (was 2px); small text under records and actions 14px (was 12px); table headings 14px muted; form submit buttons inside panels are navy (they were plain white, so no primary action stood out).
- Wording, English and French: the workbench footer no longer mentions "PostgreSQL" and "outbox"; "Authoritative domain records and history" is "Linked records and history"; "No supplementary domain projection…" is "No linked records for this item yet."; "Available lifecycle transitions" is "Next steps".
- Visible code removed: the operations catalogue link "M27 — Mortuary" is "Mortuary" / "Gestion mortuaire", and the mortuary directory footer no longer says "M27".

Kept for tests: all class names (`opsRecords`, `opsGate`, `opsPanel` …), the `@media(max-width:480px)` rule, no shadows, no text truncation, and the sentence "No further transition is defined for this record state." (a browser test waits for it).

## Tests run (source tests only)

All pass: `mortuary_screen_contract`, `m27_issue338_contract`, `ops_lang_parity`, `operations_screen_catalog`, `print_catalog_contracts`, `facility_settings_web`, `evidence_issuer_screens`, `m21_governance_screens_web`, `m22_stock_class_parity`, `m23_detail_screens`, `m23_maintenance_frontend`, `m23_no_duplicate_transitions`, `m25_dispatch_board_frontend`.

Could not run here (need installed packages): `operations_directory_navigation` (typescript), `role_dashboards` and one case of `uiux_v22_shared_contract` (react). These fail the same way without my changes.

## Not verified

- No TypeScript check, no build, no browser. The changed component was re-read by hand only. Nothing was looked at on screen at 1440, 1024 or 375, in either language.
- Browser tests not run: `m25_m27_presentation.browser.mjs`, `nav_m27_mortuary_browser.cjs`, `operations_workbench_editability.browser.mjs`, `operations_record_write_persistence.browser.mjs`, `shared_ux_states.browser.mjs`, `a11y_wcag_audit.mjs`.
- The new French texts (mortuary hints, action names, error messages, four workbench sentences) are drafts and need a read by a French-speaking member of staff.

## Faults seen and not fixed

- `apps/web/components/StoresControlPanel.tsx:43` — report tables use the raw data key as column heading ("reorderPoint", English, also on the French screen). Needs about 30 new translated headings.
- `apps/web/components/OperationsWorkbench.tsx:693` — linked-record table shows raw database column names as row headings; `:684` falls back to the raw field key when no label exists.
- `apps/web/components/ProcurementPanel.tsx:58` and the summary lines above it — money is shown in minor units with no currency formatting ("unit price (minor)").
- `apps/web/components/MortuaryWorkbench.tsx` — server refusal codes that have no plain text are still shown as the code with spaces (English), in French inside "La demande n'a pas abouti (…)". A full list of server codes is needed to translate them.
- `apps/web/components/MortuaryWorkbench.tsx:192` — case and staff identifiers are shortened with "…"; long reference numbers remain hard to read on a phone.
- `apps/web/components/MortuaryWorkbench.tsx` — the page still stacks register, summary, evidence and settings panels on the register screen; v2.4 wants a single worklist with filters. That needs layout work beyond wording.
- `apps/web/components/MortuaryDirectory.tsx:26` — the link text (`primaryAction`) is English only. The page at `/workforce/mortuary` redirects to the register, so this component may no longer be reachable.
- `tests/nav_m27_mortuary_browser.cjs:92` expects a line "M27 · <screen id>" on screen and `:156` expects a "Mortuary module navigation" nav; neither exists in the component (already so before this work). The test needs updating; the codes must not come back.
- Workbench headings: record lists and create form use h3 directly under the h1 (no h2) in `OperationsWorkbench.tsx:634-645`.

## Follow-up

Date: 5 December 2026, second worker. Presentation and wording only. Nothing committed, pushed, built or deployed. No request, permission check, state rule, validation rule or data sent was changed.

Files changed:
- `apps/web/components/OpsLang.tsx` — new `humanise(key)` and `columnLabel(t,key)`: a data key is looked up as `col.<key>`; an unknown key becomes words in sentence case ("reorderPoint" → "Reorder point"), never the raw key.
- `apps/web/components/StoresControlPanel.tsx` — report table headings use `columnLabel`; true/false cells show yes/no in the screen language.
- `apps/web/components/OperationsWorkbench.tsx` — linked-record row headings and the field-name fallback use `columnLabel`. Heading order: a screen-reader-only h2 "Records and actions" now sits between the h1 and the h3 panels (nothing visible changes); the sign-in gate title is an h2 with a class that keeps its old size.
- `apps/web/app/workforce/operations/operations.module.css` — one rule added at the end (`.opsGate h2.opsGateTitle`).
- `apps/web/components/ProcurementPanel.tsx` — amounts are formatted as money (see below).
- `apps/web/components/MortuaryWorkbench.tsx` — plain English and French sentences for the 33 refusal codes of the mortuary service and the shared permission/session refusals. An unknown code shows "This action was refused. Nothing was saved." with the code on a second, small line ("Reference for support: …"). A message that is not a code (browser or network text) shows "The request was not completed."
- `apps/web/components/MortuaryDirectory.tsx` — French link text for the five screens (same wording as the workstation subtitles).
- `apps/web/lib/ops-lang/i18n.ts` and `docs/certification/FRENCH_REVIEW_QUEUE.json` — 98 new entries (96 `col.*` headings, `proc.minorUnits`, `wb.workArea`), and three changed sentences (`proc.summary`, `proc.budget`, `proc.invoice`: the currency is now part of the amount). All new French is marked unreviewed, origin `drafted-2026-12-05`.
- `tests/ops_lang_parity.test.mjs` — `"col."` added to the list of prefixes looked up by data key (same as `"code."`).
- `tests/nav_m27_mortuary_browser.cjs` — the screen marker is now checked through `data-module-id` / `data-screen-id`, the task line under the h1, and "no M27 text in the header"; the return-links case uses the real "Mortuary navigation" nav, checks its exact links and that the shell navigation lists all five screens. No assertion was removed.

Money in procurement:
- The hospital profile gives a default currency (ISO code) only. There is no number-format setting and no minor-unit exponent in settings or in the data.
- So: the currency is the one on the record (invoice, budget) or else the hospital default currency; the number of decimals is the one the ISO currency defines, read from the browser's `Intl` data (XAF has none); grouping and decimal marks follow the screen language. No currency is written in the code.
- If no currency is saved in the hospital settings, the amount is shown as stored, followed by "minor units".
- Assumption to confirm: the server stores amounts in the ISO minor unit of the currency. I found no rule in the procurement service that says otherwise, and none that confirms it.
- The entry fields still take minor units ("Unit price (minor units)"); changing that would change the data sent.

Tests run (source tests, `node --test`), all pass: `ops_lang_parity` (10), `mortuary_screen_contract`, `m27_issue338_contract`, `operations_screen_catalog`, `print_catalog_contracts`, `facility_settings_web`, `evidence_issuer_screens`, `m21_governance_screens_web`, `m22_stock_class_parity`, `m23_detail_screens`, `m23_maintenance_frontend`, `m23_no_duplicate_transitions`, `m25_dispatch_board_frontend`, `operations_delivery_ledger`, `ops_gated_wiring`, `ops_proxy_extension_slots`, `app_shell_web`, `m31_template_designer`. `node --check tests/nav_m27_mortuary_browser.cjs` passes (syntax only).

Not verified:
- No TypeScript check, no build, no browser. Changed files were re-read by hand.
- `tests/nav_m27_mortuary_browser.cjs` was not run (needs the container stack). The other browser tests were not run.
- All new French (headings, mortuary sentences, link text) is a draft for a French-speaking member of staff to read.

Left:
- Table cells still show stored values as they are (codes such as EXPIRED, long IDs, timestamps); only headings and true/false were changed.
- Workbench panels inside a record still start at h4/h5 as before; only the missing level under the h1 was fixed.
- From the first list, still open: shortened identifiers (`MortuaryWorkbench.tsx` `personRef`) and the single-worklist layout for the mortuary register.
- `operations.module.css` has mixed line endings since the first worker's block; git normalises them on commit.
