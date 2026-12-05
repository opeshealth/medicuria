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

## Third pass (same day): layout audit, French fallbacks, staff names

Presentation only. No request, permission, state rule or data sent changed.

Layout audit (M28 `components/analytics/*`, M30 `components/content/*`):
- Button order fixed so the one navy primary comes first, then secondaries/danger:
  - `content/Activation.tsx`: Activate now before "Check impact" (was after).
  - `content/Packages.tsx`: Create package before "Use template" (was after).
  - `content/Formulary.tsx`: Submit and Approve were both navy. Now only the one the status allows is navy (Submit when Draft, Approve when Submitted); order Submit, Approve, Edit, Withdraw, Reject.
  - `analytics/Exports.tsx`: Approve and Download: navy only for the one the status allows (Approve when Requested, Download when Ready); order Approve, Download, Reject.
- 44px controls: already in both CSS files (44px, 48px under 768px; tabs 48px). No change.
- Radius: matches spec (badges 4px, controls/banners 8px, panels/cards 12px). No change.
- Tables at 375px: the 720px rule hid every table, but only Analytics, Dashboard and the Reports run list have a card version. Feed sources, Governance (2 tables), Suppression policies and the Reports result table disappeared on phones. The rule now hides a table only when a card list follows it (`.tableWrap:has(~ .cards)`); the others scroll sideways inside their panel.
- Raw ISO dates: none left on screen. The only `toISOString` uses fill date inputs or request bodies.

French fallbacks:
- `analytics/ui.tsx` `dimLabel`: more breakdown words in EN/FR (total, unit, service, specialty, payer type, site, encounter type, diagnosis, programme, day/week/month/quarter/year, male/female/other, none). "group:value" keys translate the group. An unknown key is shown as the code itself, same in both languages, instead of an English-style guess.
- `content/ui.tsx` `severityWord`: more severities in EN/FR (severe, informational, notice, caution, blocking, hard stop, contraindicated, none). Unknown value shown as the code itself. Label now "Severity: x" / "Gravité : x".

Staff names: no staff-name source exists to reuse. The only name read in the web app is the signed-in user's own name from the token (`lib/app-shell/load-shell-state.ts`); no staff directory or name-lookup route is proxied for M28/M30. Left as "Staff member · <first 8 characters>" / "Membre du personnel · …". Needs an authorized directory read (backend work, not in scope).

Tests: `node --test tests/m28_analytics_frontend.test.mjs tests/m30_content_frontend.test.mjs`: 25 pass, 0 fail.

Not verified: no TypeScript check, build or browser at 1440/1024/375; new French words need a French speaker's review.
