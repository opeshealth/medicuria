# WCAG 2.2 AA automated audit, 2026-11-08

Scope: web screens of M01-M06 and M21-M27 (clinical screens at `/workforce/clinical/<SCREEN_ID>`, scheduling, registry, notes, observations, triage, ops workbench panels M21/M22/M23/M25, nutrition, mortuary) plus the native roots `/workforce/clinical`, `/workforce/patients/new`, `/workforce/scheduling`, `/workforce/operations`, `/workforce/nutrition[/orders|/worklist|/production|/delivery]`, `/workforce/mortuary`. 79 routes (69 canonical screens of the 13 modules, M24 included for completeness, plus 10 roots), each at 320, 768 and 1280 px in EN and FR = 474 page-states.

Base: `origin/main` 3cce8b8f06071d246d0303ed03a8f1f286ae8490 (branch `w11/a11y-wcag`). Production build (`next build`), `next start` with no BFF configuration, so every data-backed screen is in its fail-closed (signed-out / unavailable) state.

## Method and tooling

* Runner: `tests/a11y_wcag_audit.mjs` (own file). Dependencies are pinned in `tests/a11y/package.json` plus lockfile (axe-core 4.10.2, playwright-core 1.56.1) and loaded from `node_modules` (no CDN at runtime). The folder is not an npm workspace, so the root lockfile is untouched. The runner drives system Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`, auto-detected, with a Playwright Chromium fallback). **If no Chromium-family browser or no dependencies are found it prints `A11Y-AUDIT SKIPPED: <reason>` and exits 0** (`A11Y_REQUIRE_BROWSER=1` makes it fail instead). Default is report-only; `A11Y_STRICT=1` exits 1 on findings; `A11Y_SHARD=i/n` splits routes across processes.
* CI: `.github/workflows/a11y-wcag-audit.yml`, `workflow_dispatch` plus a PR paths filter, `continue-on-error: true` (non-gating), uploads the JSON results as an artifact.
* Checks per page-state: axe-core tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa (includes color-contrast, target-size, name/role/value, labels, ARIA validity); html `lang`; exactly one `main` landmark; exactly one `h1`; non-empty `<title>`; French content active implies a `lang="fr"` element; own target-size check at 24x24 CSS px (WCAG 2.5.8, with the spacing and inline-text exceptions); horizontal reflow at 320 px (1.4.10); status carriers without a live region; live-region count. Keyboard-only pass: Tab through the whole document and assert every visible interactive element is reached (2.1.1), no keyboard trap (2.1.2), visible focus indicator (2.4.7), focus not obscured by overlapping content (2.4.11), every focused control has an accessible name (4.1.2). French is activated through whatever language control the screen exposes (a "Francais"/"FR" button or a language select).

## Result summary

* Before fixes: 347 raw findings over 474 page-states. 54 `keyboard-trap` and 4 `tab-reach` findings were false positives of the first probe version (focus identity by screen position; date and time inputs have several internal tab stops) and were corrected in the runner, not in the app. Genuine defects: 240 `landmark-main-count` (40 routes, no `main` landmark), 33 `fr-lang-attribute` (11 routes), 12 `aria-required-children` (2 routes), 4 `scrollable-region-focusable` (1 route). In addition every `[screenId]` route shared one generic document title ("MEDICURIA", WCAG 2.4.2); the runner now records the title per page.
* After fixes (this PR, rebuilt and re-run): 474 page-states, **0 automated findings, 0 page errors**. One intermediate re-run flagged 102 `focus-visible` findings on routes with date or time inputs; these were a probe false positive (the browser-drawn picker-indicator tab stop reports `:focus-visible` false). The 9 affected routes were re-run with the corrected probe: 54 page-states, 0 findings.
* Zero axe findings does not mean WCAG-conformant (see the section on what automated checks cannot prove).

## Defects found

| Rule id | Routes | Element | Status |
|---|---|---|---|
| structural:landmark-main-count (WCAG 1.3.1, 2.4.1) | 40: M01-S02/S04/S05/S06, M02-S01..S05 and `/workforce/scheduling`, M03-S02, M04-S04/S05, M05-S03, M21-S01..S06, M22-S01..S05, M23-S01..S05, M25-S01..S05, M27-S01..S05 | root `<section>` of RegistryWorkbench, SchedulingWorkbench, EmergencyIntakeWorkbench, BedBoard, DiagnosisWorkbench, OperationsWorkbench, MortuaryWorkbench | fixed in this PR (root element is now `<main>`) |
| structural:fr-lang-attribute (WCAG 3.1.2) | 11: M02-S01..S05, `/workforce/scheduling`, M27-S01..S05 | SchedulingWorkbench and MortuaryWorkbench roots had no `lang` although the screen switches to French | fixed (root carries the active language) |
| axe aria-required-children (WCAG 4.1.2) | 2: `/workforce/nutrition/delivery`, M26-S04 | `.tabs` (`role=tablist`) also contained the "Refresh" button | fixed (refresh moved out of the tablist; the tablist uses `display:contents` inside the original flex wrapper) |
| axe scrollable-region-focusable (WCAG 2.1.1) | 1: M04-S01 (UnintegratedScreen tables) | `.syn-route-table-wrap` | fixed (`role="region"`, `aria-label`, `tabIndex=0`); shared component, smallest hunk |
| Identical document title on all canonical screens (WCAG 2.4.2) | all `[screenId]` routes | static metadata in `layout.tsx` | fixed through `generateMetadata` in `[screenId]/page.tsx` (shared file, one added export) |
| Generic title "MEDICURIA" | `/workforce/clinical`, `/workforce/mortuary`, `/workforce/nutrition`, `/workforce/operations`, `/workforce/patients/new` | route page files | fixed in the follow-up PR: `metadata` exports (patients/new through a server `layout.tsx`, because its `page.tsx` is a client component asserted by source tests) |
| French not separately testable | M21-M23 and M25 workbenches, `/workforce/mortuary`, `/workforce/operations`, `/workforce/clinical` (24 routes) | these views show the EN heading plus a `lang="fr"` secondary line or have no locale switch, so the FR pass audits an identical DOM | fixed in the follow-up PR: EN/FR switch (`synq_lang`, html lang, `detectLang`); French only where the text was already inline, everything else falls back to EN visibly and awaits native-speaker review. Re-run: 30 routes (24 above plus nutrition and patients/new), 180 page-states, 0 findings, FR switch found on 30/30 |

Not owned (report only, no change): M24 routes produced 0 findings in the final run.

## Per-route results

"Before" is this audit on origin/main with the first probe version and includes the probe false positives described above. "After" is this PR. Counts are summed over the 6 page-states (3 widths x EN/FR) of each route.

| Route | Module | Page-states | Before (findings) | After (findings) | Remaining rule ids |
|---|---|---|---|---|---|
| `/workforce/clinical` | ROOT | 6 | 4 | 0 | - |
| `/workforce/clinical/M01-S01` | M01 | 6 | 0 | 0 | - |
| `/workforce/clinical/M01-S02` | M01 | 6 | 6 | 0 | - |
| `/workforce/clinical/M01-S03` | M01 | 6 | 0 | 0 | - |
| `/workforce/clinical/M01-S04` | M01 | 6 | 6 | 0 | - |
| `/workforce/clinical/M01-S05` | M01 | 6 | 6 | 0 | - |
| `/workforce/clinical/M01-S06` | M01 | 6 | 6 | 0 | - |
| `/workforce/clinical/M02-S01` | M02 | 6 | 9 | 0 | - |
| `/workforce/clinical/M02-S02` | M02 | 6 | 9 | 0 | - |
| `/workforce/clinical/M02-S03` | M02 | 6 | 9 | 0 | - |
| `/workforce/clinical/M02-S04` | M02 | 6 | 9 | 0 | - |
| `/workforce/clinical/M02-S05` | M02 | 6 | 9 | 0 | - |
| `/workforce/clinical/M03-S01` | M03 | 6 | 0 | 0 | - |
| `/workforce/clinical/M03-S02` | M03 | 6 | 6 | 0 | - |
| `/workforce/clinical/M03-S03` | M03 | 6 | 0 | 0 | - |
| `/workforce/clinical/M03-S04` | M03 | 6 | 0 | 0 | - |
| `/workforce/clinical/M03-S05` | M03 | 6 | 0 | 0 | - |
| `/workforce/clinical/M04-S01` | M04 | 6 | 4 | 0 | - |
| `/workforce/clinical/M04-S02` | M04 | 6 | 0 | 0 | - |
| `/workforce/clinical/M04-S03` | M04 | 6 | 0 | 0 | - |
| `/workforce/clinical/M04-S04` | M04 | 6 | 6 | 0 | - |
| `/workforce/clinical/M04-S05` | M04 | 6 | 6 | 0 | - |
| `/workforce/clinical/M04-S06` | M04 | 6 | 0 | 0 | - |
| `/workforce/clinical/M04-S07` | M04 | 6 | 0 | 0 | - |
| `/workforce/clinical/M05-S01` | M05 | 6 | 0 | 0 | - |
| `/workforce/clinical/M05-S02` | M05 | 6 | 0 | 0 | - |
| `/workforce/clinical/M05-S03` | M05 | 6 | 6 | 0 | - |
| `/workforce/clinical/M05-S04` | M05 | 6 | 0 | 0 | - |
| `/workforce/clinical/M05-S05` | M05 | 6 | 0 | 0 | - |
| `/workforce/clinical/M06-S01` | M06 | 6 | 0 | 0 | - |
| `/workforce/clinical/M06-S02` | M06 | 6 | 0 | 0 | - |
| `/workforce/clinical/M06-S03` | M06 | 6 | 0 | 0 | - |
| `/workforce/clinical/M06-S04` | M06 | 6 | 0 | 0 | - |
| `/workforce/clinical/M06-S05` | M06 | 6 | 0 | 0 | - |
| `/workforce/clinical/M21-S01` | M21 | 6 | 6 | 0 | - |
| `/workforce/clinical/M21-S02` | M21 | 6 | 6 | 0 | - |
| `/workforce/clinical/M21-S03` | M21 | 6 | 6 | 0 | - |
| `/workforce/clinical/M21-S04` | M21 | 6 | 6 | 0 | - |
| `/workforce/clinical/M21-S05` | M21 | 6 | 6 | 0 | - |
| `/workforce/clinical/M21-S06` | M21 | 6 | 6 | 0 | - |
| `/workforce/clinical/M22-S01` | M22 | 6 | 6 | 0 | - |
| `/workforce/clinical/M22-S02` | M22 | 6 | 6 | 0 | - |
| `/workforce/clinical/M22-S03` | M22 | 6 | 6 | 0 | - |
| `/workforce/clinical/M22-S04` | M22 | 6 | 6 | 0 | - |
| `/workforce/clinical/M22-S05` | M22 | 6 | 6 | 0 | - |
| `/workforce/clinical/M23-S01` | M23 | 6 | 6 | 0 | - |
| `/workforce/clinical/M23-S02` | M23 | 6 | 6 | 0 | - |
| `/workforce/clinical/M23-S03` | M23 | 6 | 6 | 0 | - |
| `/workforce/clinical/M23-S04` | M23 | 6 | 6 | 0 | - |
| `/workforce/clinical/M23-S05` | M23 | 6 | 6 | 0 | - |
| `/workforce/clinical/M24-S01` | M24 | 6 | 6 | 0 | - |
| `/workforce/clinical/M24-S02` | M24 | 6 | 0 | 0 | - |
| `/workforce/clinical/M24-S03` | M24 | 6 | 6 | 0 | - |
| `/workforce/clinical/M24-S04` | M24 | 6 | 6 | 0 | - |
| `/workforce/clinical/M24-S05` | M24 | 6 | 6 | 0 | - |
| `/workforce/clinical/M24-S06` | M24 | 6 | 0 | 0 | - |
| `/workforce/clinical/M25-S01` | M25 | 6 | 6 | 0 | - |
| `/workforce/clinical/M25-S02` | M25 | 6 | 6 | 0 | - |
| `/workforce/clinical/M25-S03` | M25 | 6 | 6 | 0 | - |
| `/workforce/clinical/M25-S04` | M25 | 6 | 12 | 0 | - |
| `/workforce/clinical/M25-S05` | M25 | 6 | 6 | 0 | - |
| `/workforce/clinical/M26-S01` | M26 | 6 | 0 | 0 | - |
| `/workforce/clinical/M26-S02` | M26 | 6 | 6 | 0 | - |
| `/workforce/clinical/M26-S03` | M26 | 6 | 6 | 0 | - |
| `/workforce/clinical/M26-S04` | M26 | 6 | 6 | 0 | - |
| `/workforce/clinical/M27-S01` | M27 | 6 | 9 | 0 | - |
| `/workforce/clinical/M27-S02` | M27 | 6 | 9 | 0 | - |
| `/workforce/clinical/M27-S03` | M27 | 6 | 9 | 0 | - |
| `/workforce/clinical/M27-S04` | M27 | 6 | 9 | 0 | - |
| `/workforce/clinical/M27-S05` | M27 | 6 | 9 | 0 | - |
| `/workforce/mortuary` | ROOT | 6 | 0 | 0 | - |
| `/workforce/nutrition` | ROOT | 6 | 0 | 0 | - |
| `/workforce/nutrition/delivery` | ROOT | 6 | 6 | 0 | - |
| `/workforce/nutrition/orders` | ROOT | 6 | 6 | 0 | - |
| `/workforce/nutrition/production` | ROOT | 6 | 6 | 0 | - |
| `/workforce/nutrition/worklist` | ROOT | 6 | 0 | 0 | - |
| `/workforce/operations` | ROOT | 6 | 0 | 0 | - |
| `/workforce/patients/new` | ROOT | 6 | 0 | 0 | - |
| `/workforce/scheduling` | ROOT | 6 | 9 | 0 | - |

## What this run covered and did not

* Screens were audited in their fail-closed state (no BFF, no session): sign-in or unavailable panels, forms that render without data, directory tables. Authenticated data states, error banners after a failed call, modal and dialog flows, and behaviour after a live backend response were not exercised, so contrast, focus return and live-region announcements in those states are unverified.
* 24 of 79 routes expose no language switch, so the FR pass there repeats the EN DOM.
* Only headless system Chrome was used: no Firefox or Safari, no real mobile browsers, no 200 or 400 percent zoom beyond the 320 px reflow check, no text-spacing override test.

## What automated checks cannot prove

* Screen-reader behaviour (NVDA, JAWS, VoiceOver, TalkBack): reading order, whether live-region text is announced at the right moment and politeness, whether tablist semantics and `display:contents` wrappers are exposed correctly, whether the fail-closed messages are understandable when announced.
* Cognitive load and plain language (WCAG 3.2 and 3.3): consistent help, error prevention for clinical commands, session timeouts and re-authentication (2.2.1), redundant entry (3.3.7), accessible authentication (3.3.8).
* Quality of accessible names (axe only checks presence), meaningful focus order beyond DOM order, dragging alternatives (2.5.7), motion preferences, colour-only meaning in clinical status chips, zoom and text spacing, print and PDF outputs, native mobile shells.
* Whether the French translations are linguistically and clinically correct.

No accessibility certification or conformance claim is made. Module acceptance statuses in `registers/acceptance/modules/*.json` remain `unverified`.

## Reproduce

```
npm ci && npm run build --workspace packages/ux-core && npm run build --workspace apps/web
npm ci --prefix tests/a11y
(cd apps/web && ../../node_modules/.bin/next start --port 3000) &
node tests/a11y_wcag_audit.mjs   # A11Y_STRICT=1 to gate, A11Y_ROUTES=M21-S0 to filter, A11Y_SHARD=0/4 to shard
```

A single process takes well over an hour for all 474 page-states; use shards.
