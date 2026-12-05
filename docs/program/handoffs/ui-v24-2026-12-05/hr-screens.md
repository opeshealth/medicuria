# Human resources and payroll (M24) screens against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed. Presentation and wording only: no request, permission check, state rule, validation rule, calculation or data sent was changed.

## Files changed

- `apps/web/components/hr/ui.tsx` — new `fmtDay()`: a calendar day ("2026-12-05") shown in the hospital date format (M29 profile via `showTime`), read at midday UTC so no time zone moves it to another day.
- `apps/web/components/hr/Hub.tsx` — the screen code ("M24-S01" …) above each card title is gone.
- `apps/web/components/hr/Preparation.tsx` — adjustment state was the raw server value ("REQUESTED"); now plain words, also inside the "not available in the current status" reason. Adjustment amounts carry their currency when the record has one. Amount label names the period currency ("Amount (XAF)") once a period is chosen, with a plain format hint under the field. Period, rule and run dates in hospital format.
- `apps/web/components/hr/Approval.tsx` — run and variance dates in hospital format; reconciliation totals now show the run currency.
- `apps/web/components/hr/Directory.tsx`, `Employment.tsx`, `Roster.tsx`, `Attendance.tsx` — hire, effective, period, work, leave and holiday dates in hospital format; department pickers show the department name (code only if no name).
- `apps/web/components/hr/hr.module.css` — on phones only tables that have a card version are hidden; the payroll variance table (no card version) was disappearing on phones and now scrolls inside its block.
- `apps/web/lib/hr/i18n.ts` (EN and FR) — "The action was refused (some_code)" no longer shows the server code; new keys `pp.amountIn`, `pp.amountHint`, `enum.adjst.*`; `pp.amount` reworded.

Money: amounts in M24 are decimal strings in major units; `showMoney` groups digits without assuming decimals and entry is sent as typed (server validates). No decimals are assumed or converted, so no refusal path was needed.

## Tests run

`node --test`: `m24_hr_frontend` 15/15, `facility_settings_web` 10/10, `facility_zone_screens` 1/1 pass. `hr_employment_persistence` (needs typescript) and `unified_workspace_navigation` (needs react) cannot run here; same without these changes.

## Not verified

No TypeScript check, build or browser; nothing seen at 1440/1024/375 or in French on screen. New French texts need a read by a French-speaking member of staff. `:has()` relies on a current browser.

## Faults left

- `components/hr/Approval.tsx:244-247` — prepared/submitted/decided by show raw user identifiers (mono), not names.
- `components/hr/Preparation.tsx:63` — rule-set problems listed as raw validator strings (mono, English).
- `components/hr/Preparation.tsx:157` — pay breakdown shows rule component codes (HOUSING, OT) as entered in the rules JSON; no display names exist.
- `components/hr/Preparation.tsx:79-84,106-108` — country, employer and currency are typed codes (FR, CM, XAF); should be pickers from hospital settings. Rules entry is raw JSON.
- `components/hr/Approval.tsx:285-286` — confirmation currency is a free text box (prefilled from the payment).
- `components/hr/ui.tsx:66-70` — the HR frame still has its own language picker and a sub-navigation of six buttons; the page has the eyebrow "Staffing and payroll" plus the h1 (one title, but the eyebrow duplicates the shell).
- `components/hr/MyWorkday.tsx:65` — times use `Intl` short style in the workday time zone, not the hospital date format.
- `components/hr/Roster.tsx:72,83,125`, `Attendance.tsx:166,189` — shift templates and leave types are shown by code only (no name field in the data).
- `components/hr/Directory.tsx:57`, `Roster.tsx:56` — department shown as code.
- `components/hr/hr.module.css` — `.btn` colour depends on global `--button-fill`; `.card`/`.state` use 12px (panel) corners, `.timeline li` 3px left rule.

## HR manager home (office dashboard — not edited, owned by another worker)

Not reviewed in depth here; `apps/web/components/dashboards/office/` and `apps/web/lib/dashboards/office.mjs` were left untouched. Check there: links into M24 use canonical `/workforce/clinical/M24-S0x` routes, no screen codes in card text, payroll totals with record currency, and dates via `showTime`.

## Second pass (5 December 2026)

Presentation and wording only; no request, permission, state rule, validation or data sent changed. Nothing built, committed or pushed.

Fixed:
- Prepared/submitted/decided/reversed by (S06), captured/approved by (S04), requested/decided by (S02 account changes): no name is loaded for these user IDs, so they now read "Staff member 1a2b3c4d" / "Membre du personnel …" (new `staffWho()` in `ui.tsx`, key `common.staffMember`), not raw monospace IDs.
- Rule-set checker problems: a translated lead-in says they are system text in English; the list is marked `lang="en"`.
- Pay breakdown: a translated note explains items show the codes from the approved rules (no display names exist in the data).
- Country/currency fields (rules and periods) and the payment confirmation currency: no existing read lists hospital options, so a clear EN/FR hint was added instead of a picker. Typing rules unchanged.
- HR frame: eyebrow "Staffing and payroll" now hidden inside the shell (same `OutsideShell` as the language picker, which was already hidden there).
- MyWorkday: times use the hospital format `showTime` (hospital time zone from the M29 profile) instead of `Intl` in the workday time zone.
- Department shown by name (from the already-loaded organisation read) in the directory table/cards, the directory filter and roster list; code only if no name.
- CSS: primary `.btn` is navy (#073656) with white text, not `--button-fill`; `.card` and `.state` use the 8px control radius (panels keep 12px).

Tests: `node --test tests/m24_hr_frontend.test.mjs` 15/15 pass.

Still open:
- Sub-navigation of six screen links in the HR frame is kept (no shell equivalent confirmed); review against the shell sidebar.
- Country/employer/currency remain typed codes; a picker needs a settings read that lists them. Rules entry is still raw JSON.
- Shift templates and leave types still shown by code (no name field).
- MyWorkday now shows the hospital time zone; if a staff workday time zone ever differs from the hospital's, times would be shown in hospital time.
- `.timeline li` 3px left rule unchanged.

Not verified: no TypeScript check, build or browser; nothing seen at 1440/1024/375 or in French on screen. New French texts need a read by a French speaker.
