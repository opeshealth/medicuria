# Analytics (M28), content governance (M30), documents (M31) against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed. Presentation and wording only; no request, permission check, state rule, validation or data sent changed. Codex PR #535 routes and tests untouched.

## Files changed

M28 analytics:
- `apps/web/components/analytics/ui.tsx` — new `fmtDay()` shows a calendar day in the hospital date format (facility profile), no time.
- `Dashboard.tsx` — period dates in hospital format; source status shown as plain words (`enum.source.*`) instead of the raw value; internal source key no longer shown beside the source name.
- `Analytics.tsx`, `Exports.tsx`, `Reports.tsx` — period dates in hospital format. Reports: a failed run shows the plain error text instead of "Failure code: <server code>".
- `Hub.tsx` — screen code (M28-S0x) no longer shown above each card.
- `apps/web/lib/analytics/i18n.ts` — generic refusal message no longer shows the server code (EN/FR).

M30 content:
- `apps/web/components/content/Hub.tsx` — screen code (M30-S0x) no longer shown above each card.
- `apps/web/lib/content/i18n.ts` — generic refusal message no longer shows the server code (EN/FR).

M31 documents:
- `apps/web/app/hospital-documents/document-library.css` — card head and kind label 14px (were 12px).
- No change needed in `components/m31/*` or `app/workforce/printables`: no hardcoded hospital name/address found; states, retries and 44px controls already present.

## Tests run

`node --test` m28_analytics_frontend, m30_content_frontend, hospital_document_unification, m31_template_designer, m31_retention_settings, clean_public_page_routes: 50 pass, 0 fail.

## Not verified

No TypeScript check, build or browser; no look at 1440/1024/375 in either language. Browser tests (m31_document_print, m31_document_signing, m31_template_editor_persistence, hospital_document_unified_browser, clean_public_page_routes.browser) not run. New French sentence needs review by a French speaker.

## Second pass (same day): faults from the first pass fixed

- `analytics/ui.tsx`: new `humanize()` (readable fallback for any key), `staffRef()`, `dimLabel()` (breakdown keys in EN/FR: All, Ward, Department, Sex, Age band, Payer, Facility, Unknown).
- `Exports.tsx`: export shows the report name from the runs list the screen already reads; humanised key if not found. No new request.
- `Analytics.tsx`: breakdown column uses `dimLabel`.
- `Governance.tsx`: metric/report name in bold; key and version only as small secondary text; report metric list shows metric names (from the metrics list already read), humanised otherwise; decision button labels use the name.
- `Reports.tsx`: report card shows "Version n" instead of the key; metric list humanised.
- `content/ui.tsx`: `humanize()`, `staffRef()`, `severityWord()` (EN/FR).
- `Packages.tsx`: rule result shows humanised rule name, plain severity word, code as small reference.
- `Approvals.tsx`: unknown safety items show "Other safety item" / "Autre élément de sécurité" with label: value lines, never JSON.
- Staff IDs in `Approvals`, `Activation`, `Formulary`, `Governance` (content) show "Staff member · <first 8 characters>". No name source is read on these screens: they need a staff-name lookup.
- `m31/DocumentPrintPanel.tsx:81`: status without a label is shown humanised.

Tests re-run: same six files, 50 pass, 0 fail.

## Faults left

- Staff names: content screens show "Staff member · ref" until a name lookup is added (needs an authorized directory read).
- M31 raw-status fallbacks still at `components/m31/DocumentArchive.tsx:44`, `DocumentContentPanel.tsx:63`, `DocumentSigningPanel.tsx:122`, `RetentionCatalogueForm.tsx:52`.
- `dimLabel` and `severityWord` word lists cover common keys only; others are humanised English-style words also on the French screen.
- `apps/web/components/content/*`: IDs such as product version, previous package id and definition hash remain monospace (data entry/verification fields).
- Not checked in a browser or with TypeScript.
