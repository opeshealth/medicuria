# Office role homes restyled to the v2.4 "My work" pattern (2026-12-05)

Scope: presentation only. Serves reception, billing/cashier/insurance, HR, stores/procurement/maintenance, hospital management and system administration (everything `OfficeDashboard` renders).
Status: source edited in the `Medicuria-int` worktree, not committed, not built, not run in a browser. This is not acceptance evidence.

## What changed

| File | Change |
| --- | --- |
| `apps/web/components/dashboards/office/OfficeDashboard.tsx` | New page order and layout (below). Added `SIDE_PANELS`, `SUMMARY`, `cut`, `tabCount`; the tab state lives in `OfficeDashboardView`. |
| `apps/web/components/dashboards/office/office.module.css` | New block at the end of the file (after the comment "My work: page title..."). Earlier rules are untouched and still apply. |
| `apps/web/lib/dashboards/office.mjs` | Two new words in `OFFICE_TEXT`, English and French: `myWork` ("My work" / "Mon travail") and `lists` ("Work lists" / "Listes de travail"). |
| `apps/web/lib/dashboards/office.d.mts` | The same two keys added to the text type. |

Page order now:

1. Title "My work" (28/36, bold), the role area on the line under it (the former title, for example "Reception and registration"), then "Updated hh:mm". Date chip and Refresh on the right.
2. Urgent banner, only when something is urgent: pale red background, red border, slimmer rows. With nothing urgent it stays one quiet line.
3. Quick actions as large buttons in a grid; the first is navy, the others white.
4. Management and system administration only: the figures row ("Today at a glance") stays above the lists, as the spec allows for executive and platform roles and as the existing test requires.
5. Board: one white card (8 of 12 columns) holding the work lists as tabs, and a column beside it (4 of 12).
   - Reception, finance, HR, stores: every list is a tab; the column beside holds the figures as one compact list.
   - Management: "Service incidents" sits beside; the other lists are tabs.
   - System administration: "Access reviews" sits beside; the other lists are tabs.
   - Below 1200px the card and the column stack at full width.

Tabs: every list stays in the page; unselected ones carry the `hidden` attribute. A tab shows a count only when every read behind that list succeeded and the rows could be derived. The count is the number of rows in the list; it gets a "+" when a read behind it may have stopped at its page limit (a `hasMore`/`nextCursor` flag, or 100 or more rows returned). Six tables that summarise rather than list work (claims by status, roster gaps, wards, flow, indicators, backup posture) never show a count. A list that failed to load shows no count and keeps its own "could not be read" message.

## Deliberately kept

- Every read, the source planning, the permission filter on actions (`statuses`), `visible(...)`, all state messages and every link target.
- `data-office-dashboard`, `data-office-urgent`, `data-count`, `data-urgent`, `data-urgent-unavailable`, `data-office-panel`, `data-phase`, `data-index` (still the list's position in the board definition), ids `office-title`, `office-urgent`, `office-figures`, `office-panel-<id>`.
- Order the test checks: urgent, then `nav.actions`, then the kit grid before the figures (figures before the grid for management and system administration). The board is still a kit `DashboardGrid`.
- Table rendering, the 8-row limit and "Showing the first 8 rows", the occupancy meter.
- New attributes: `data-office-queue`, `data-tabbed`, `data-place` on the figures section.

## Spec items for these roles NOT done, and why

- One home per role (R08 receptionist, R25 cashier, R26 accountant, R28 procurement officer, R29 storekeeper, R31 HR officer, and so on). The dashboard is chosen by work area, so cashier and accountant share the finance home, and storekeeper, procurement and maintenance share the stores home. Splitting them needs role information the component does not receive.
- Role home names from the spec ("Patient reception", "Cashier desk", "Procurement desk"...). The context line shows the existing board title; the titles in the text table were left as they are.
- Quick actions exactly as listed in the spec (for example "Confirm arrival", "Find invoice", "Reprint receipt", "Count stock", "Review approval"). The existing action list and its permission filter were kept unchanged.
- Worklist filters (service, appointment state, tender, period, department, supplier, location...). The reads return one bounded page with no filter parameters; only the tabs were added.
- Spec columns the reads do not return on these lists: patient name and record number on reception and invoice rows, next destination, payer allocation, lot/bin and held/available on stock rows, supplier and delivery due.
- A contextual action button on each row (the "Inspect" button in the reference). Rows have no per-row link target in the panel definitions; each list keeps its "Open full list" link.
- Cash session, till totals by tender, reconciliation variance, count variance, supplier qualification, contract or credential expiry: no read behind this dashboard provides them.
- Exact totals on tabs when a list is longer than one page: the services give no total for these lists, so the tab says "n+".
- Persistent urgent banner with one named action button, as in the reference: the banner keeps the existing list of alert links.

## Unsure, for the reviewer

- Management and system administration place one existing list beside the card (`SIDE_PANELS`). For system administration that keeps the old order; for management "Service incidents" was already last. Change the map if another list should sit there.
- The first tab is always the first list of the board definition.
- Quick actions follow the doctor home (equal-width grid) rather than the reference picture (content-sized buttons).

## Tests to run (none could be run here: no node_modules)

- `node --test tests/office_dashboards.test.mjs` (static render, order, failed-read wording, CSS rules).
- `node tests/test_tsx_syntax.cjs` and the web type check / build (`tsc`, `next build`) for `OfficeDashboard.tsx` and `office.d.mts`.
- `node --test tests/unified_workspace_home.test.mjs tests/app_shell_web.test.mjs` (role home switch).
- A browser look at 1440, 820 and 390 wide, English and French, for reception, finance, HR, stores, management and system administration, including one list that fails to load.

Checked here: both `.mjs` files parse (`node --check`); the `.tsx` transpiles without syntax errors (TypeScript 5.8 `transpileModule`, syntax only, no type check); the CSS has no hex colour, no banned word and no pixel font size.
