# Office role homes (reception, finance, HR, stores, management, system administration) against UI/UX v2.4

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing built, committed, pushed or deployed. Presentation only: no request, endpoint, permission or data sent changed.

## Files changed

- `apps/web/lib/dashboards/office.mjs`
  - Backup posture (system administration home): when the server reports `UNKNOWN` (or no overall state, or `NOT_CONFIGURED`/`NO_POLICY`/`NONE`) the tile reads "Not yet known" / "Pas encore connue", neutral tone, no "Check backups" badge, with a hint that no approved backup policy or verified full backup is on record yet. The tile links to M40-S03 Backups and verification. It no longer raises "Backup posture needs attention" in the urgent strip in that case; `ATTENTION` still does. Panel rows with an unknown state show a neutral "Not yet known" badge. Nothing says a backup exists unless the server reports one.
  - `statusText`: a code with no translation is shown as plain words (`NOT_CONFIGURED` -> "Not configured") via new `readable()`, instead of the raw code. In French such a fallback is English words; add the code to `STATUS_TEXT` when it appears.
  - Dates: `showDate`/`showTime`/`showDateTime` use `ctx.when` (hospital format from the M29 profile) when given; the Intl fallback stays for tests. Calendar days are read at midday UTC.
  - HR: "Change" column shows the change kind as words, not the code. Reception: "Reason code" column renamed "Reason" and the value shown as words.
- `apps/web/lib/dashboards/office.d.mts` — `OfficeCtx.when?`, `readable`.
- `apps/web/components/dashboards/office/OfficeDashboard.tsx` — passes the hospital date format (`lib/facility-profile` `showTime`) as `ctx.when`; "Updated hh:mm" uses it too.
- `tests/office_dashboards.test.mjs` — two new tests (posture unknown EN/FR, never urgent; readable codes; hospital date hook).

## Links

Links use the catalog address (e.g. `/workforce/hr/staff-directory`). `next.config.ts` rewrites every catalog address to `/workforce/clinical/<screen>` and `proxy.ts` redirects coded paths to it, so these already land on the canonical renderer without showing a code in the URL. Left unchanged on purpose; existing tests assert these addresses.

## Tests run

- `node --check` on `office.mjs` and the test file: pass.
- The two new tests, run standalone against `office.mjs` (copy in scratchpad, no React): 2/2 pass.
- Full `tests/office_dashboards.test.mjs`: cannot run here (`Cannot find module 'react'`), same as before these changes.

## Not verified

No TypeScript check, build or browser; nothing seen at 1440/1024/375 or in French on screen. The CSS already sets 44px controls (48–52px below 768px) and stacks quick actions full width on phones; not re-checked visually. French wording needs a read by a French-speaking member of staff.

## Left open

- HR home has no payroll source, so no payroll totals are shown; adding one would need a new read (not done: no new endpoints). Money elsewhere already carries the record currency (`formatMinor`, never summed across currencies).
- Data identifiers still shown as received: reception clinic `resourceCode`, HR `department_code`, stores `asset_ref`, staff number. No name field in those bodies.
- The fallback words for unknown codes are English in French mode.
