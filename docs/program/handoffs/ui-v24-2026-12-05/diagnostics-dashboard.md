# Diagnostics role homes restyled to the v2.4 "My work" pattern (2026-12-05)

Scope: presentation only. Serves the pharmacy, laboratory, imaging and blood bank homes (everything `DiagnosticsDashboard` renders).
Status: source edited in the `Medicuria-int` worktree, not committed, not built, not run in a browser. This is not acceptance evidence.

## What changed

| File | Change |
| --- | --- |
| `apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx` | New `Board` component (tabbed card plus a column beside it); each role's panels are passed to it; header, urgent wrapper and quick actions in `DiagnosticsView`. The panels themselves (ids, columns, rows, states, links) are unchanged text moved into the board. |
| `apps/web/components/dashboards/diagnostics/diagnostics.module.css` | New block at the end of the file (after the comment "My work: page title..."). Earlier rules are untouched. |
| `apps/web/lib/dashboards/diagnostics.mjs` | New words, English and French: `myWork`, `lists`, `quickActions`, and an `actions` table per role (labels for the quick actions). No logic changed. |

`diagnostics.d.mts` did not need a change (the text is typed loosely there).

Page order now:

1. Title "My work" (28/36, bold) with one context line under it: the area and its former subtitle ("Pharmacy · Prescriptions, interventions..."). "Read at ...", a date chip and a bordered Refresh button on the right.
2. Urgent banner (`#diag-urgent`), pale red with a red border only when there are urgent items. With only failed reads it stays a plain card with the warning; with nothing urgent it stays one quiet line.
3. Quick actions as large buttons, the first navy. Each opens a screen that this home's lists or alerts already open (keys of the existing `TARGETS` table); no other destination was added.
   - Pharmacy: dispensing queue, clinical release, dispensing exceptions, medicine stock.
   - Laboratory: bench worklist, critical results, laboratory orders.
   - Imaging: acquisition worklist, report, verification, requests.
   - Blood bank: inventory, intake and screening, compatibility and reservation, issue and return.
4. Board: a white card (two thirds) with the work lists as tabs, and one panel beside it (one third). Stacks below 1200px.
   - Pharmacy: tabs = prescriptions, register checks, stock alerts; beside = interventions. The figures row stays under the board.
   - Laboratory: tabs = critical results, bench worklist; beside = specimens by status (compact list). The two "Not connected" panels (turnaround, quality control) stay under the board.
   - Imaging: tabs = request worklist, reports to write, reports to verify, scheduled for acquisition; beside = critical findings.
   - Blood bank: tabs = available units by expiry, reserved, quarantine; beside = units by state (compact list).

Tabs: every list stays in the page; unselected ones carry the `hidden` attribute. A tab shows a count only when its reads succeeded (phase `ready` or `empty`); the number is the same list length the panel already uses, with "+" when the read was capped (the same `capped` flag the panel's "Showing n of at least m" line uses). "Stock alerts" has no count. A list that is loading, denied, switched off or unavailable shows no count and keeps its own message.

## Deliberately kept

- Every read, `readSource`, `useDiagnosticsReads`, all derivations, all state messages, every existing link target.
- `data-diagnostics-home`, `data-urgent-strip`, `data-urgent`, `data-tone`, `data-calm`, `data-gap`, `data-kpi-row`, `data-span`, and every `diag-*` panel id.
- Order the test checks: pharmacy urgent, queue, interventions, figures row; laboratory urgent, critical, bench, status; blood bank urgent, expiry, reserved, quarantine, states.
- The CSS strings the test looks for (`@media(max-width:600px)`, the 300px urgent grid, the focus outline), no negative `order`, no text under 14px, all links and buttons at least 44px high.
- New attributes: `data-diagnostics-queue`, `data-alert` on the urgent wrapper.

One order change: on the imaging home "Critical findings" now comes after the four tabbed lists in the page (it sits beside them on screen). No test checks the imaging order.

## Spec items for these roles NOT done, and why

- Separate homes for R11 pharmacist, R15 laboratory technician, R18 radiographer and R19 radiologist (and their spec names "Dispensing work", "Laboratory bench", "Imaging acquisition", "Imaging reporting"). The home is chosen by work area; radiographer and radiologist share the imaging home.
- Spec quick actions that point at screens this home did not already open (dispensing workbench, result entry, specimen review, study viewer, screening review). Adding them would be new link targets, and this component has no per-screen permission information to hide a denied one.
- Worklist filters (station, analyzer, modality, room, reader, date). The reads are single bounded pages with no filter parameters; the existing "by stage", "by modality", "by priority" and "by group" counts are kept inside their lists.
- Spec columns the reads do not return: patient name and record number on laboratory and imaging rows, medicine strength and reservation on pharmacy rows, analyzer and test, room, screening state, responsible reader.
- A contextual action on each row: rows carry no per-row link; each list keeps its "Open" link.
- Turnaround breaches, quality control, the controlled-drug register view and the crossmatch queue: still shown honestly as "Not connected", as before.
- Device quarantine, equipment faults, schedule conflicts, comparison studies: no read behind this home provides them.
- Exact totals when a read is capped: the tab says "n+".

## Unsure, for the reviewer

- Laboratory opens on the "Critical results" tab (first in the page order the test requires), not on the bench worklist.
- The quick-action wording is new text (English and French) and should be read by someone who knows the departments' vocabulary.
- The header now shows "My work" instead of the department name as the heading; the department name moved to the context line.

## Tests to run (none could be run here: no node_modules)

- `node --test tests/dashboards_diagnostics.test.mjs` (static render in both languages, order, states, text key parity, CSS rules).
- `node tests/dashboards_diagnostics.browser.mjs` (desktop, tablet and phone; overflow, 14px minimum, 44px targets, canonical links, failure states).
- `node tests/test_tsx_syntax.cjs` and the web type check / build for `DiagnosticsDashboard.tsx`.
- `node --test tests/unified_workspace_home.test.mjs` (role home switch).

Checked here: `diagnostics.mjs` parses and its English and French tables have the same keys with no shared new strings and no specification codes; every quick-action key exists in `TARGETS`; the `.tsx` transpiles without syntax errors (TypeScript 5.8 `transpileModule`, syntax only, no type check); the CSS keeps the three strings the test requires, has balanced braces, no hex colour, no banned word and no text under 14px.
