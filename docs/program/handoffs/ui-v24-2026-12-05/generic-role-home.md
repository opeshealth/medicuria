# Generic role home restyled to the "My work" pattern (UI/UX v2.4)

Date: 5 December 2026. Worktree: `Medicuria-int`. Nothing committed, pushed, built or deployed by this piece of work.

Serves every staff role without its own dashboard (procurement, facilities, transport, dietetics, mortuary, audit, facility administration, health programmes and others) and the platform home.

## Files changed

- `apps/web/components/app-shell/ModuleHome.tsx`
- `apps/web/components/app-shell/RoleDashboard.tsx`
- `apps/web/components/app-shell/workspace-home.module.css` (rewritten)
- `apps/web/lib/app-shell/role-dashboard.mjs` and `.d.mts` (one new text, `calm`, English and French)

`WorkspaceOverview.tsx` was not edited; its look changed through the stylesheet only.

## What changed

1. **Title.** Signed-in staff on the generic home see "My work" / "Mon travail" at 28/36 (24/32 on phones), with the work area's name under it (for example "Procurement and suppliers"). The area name comes from the existing catalogue and is shown only when the server status for that area is "available" or "check"; "Health programmes" / "Programmes de santé" is shown for the programmes team home.
2. **Urgent banner.** The "Needs attention now" block is a slim red banner only when at least one urgent list returned something (`data-urgent` on the section, warning icon in the heading). When every urgent list was read and is empty, and no list failed, one quiet line shows instead: "Nothing needs your attention right now." / "Rien à traiter en urgence pour le moment." (`data-calm`), with the Refresh button kept. Any other mix (loading, no access, sign-in needed, unreadable) keeps the cards and their own words, without red.
3. **Quick actions.** The starting tasks are one compact row of 48px buttons (icon and label). The first is navy, the rest white with an outline. The "Start a task" heading, the group names and each task's description are still in the page for screen readers but not drawn. "More starting tasks" is a plain link-style disclosure under the row.
4. **Work lists.** "Your work today" is one white card holding compact count tiles (lighter border, 8px corners, smaller minimum height).
5. **Secondary panels.** On screens 1200px and wider the work column takes 2/3 (8 of 12) and "At a glance" 1/3 (4 of 12) when it is shown; the old 1.3/1 split is gone. Panels use the lighter border, 20px padding and smaller headings and figures.
6. **Help and privacy.** No longer a ruled footer band: two plain cards in a row under the work, stacking on narrow screens.
7. **Narrow screens.** Gutters 32 / 24 / 16; one column below 1200px; quick actions full width on phones.

## Deliberately kept

- Every data read, status and permission check, state message and link target. No new request. The pre-existing uncommitted change to the `dash` line in `ModuleHome.tsx` was already in the worktree and was left untouched.
- All `data-*` attributes, ids and the order of blocks: alerts, tasks section (quick actions, more starts, work lists), overview, help. New attributes only: `data-my-work`, `data-urgent`, `data-calm`. One new wrapper `div` (class `quick`) around the task groups.
- `<h1>Your workspace</h1>` stays the single h1 because tests match it exactly. On the signed-in generic home it is hidden from view and "My work" is an h2, the same arrangement the doctor, nurse and office homes use. It is still visible on the platform home, the sign-in and setup states, and when a diagnostics home is shown without a confirmed area.
- Class names tests match exactly: `task`, `taskGroup`, `moreStarts`, `sectionHeading`, `overview`, `overviewPanel`, `empty`, and the `.dashGrid` rules.
- Failed reads still say so (service notice and the "Unavailable…" card text). Cards are only hidden in the calm case described above.
- The attendance panel in the help row keeps its previous heading, text and icon sizes.

## Spec items not done, and why

- **Quick actions across the full width above an 8/4 split.** `tests/workspace_recommendations.browser.mjs` requires the overview to sit to the right of, and level with, the whole tasks section at 1440px, and the help block to sit below both. So quick actions sit at the top of the left column, and help stays under the work instead of in the right column.
- **Title as h1 (C04).** Blocked by the exact-match test above; see "Deliberately kept".
- **Context line with role, assignment, shift, freshness.** Only the work area name is available to this component without a new read. No date chip either: the facility day is set by hospital settings, not the browser.
- **Main worklist as a table with filters, counts per filter, 48px rows, last refresh time.** The generic home only has list counts per card; rows would need new reads per role (procurement, biomedical, dispatch, mortuary, audit). Not presentation.
- **Role-specific quick actions and secondary panels** (for example "New requisition", "Pending approvals"). The home keeps the existing starting tasks and count cards.
- **Calm state hides the empty urgent cards and their "Open" links.** The same lists remain reachable from the navigation.

## Not verified

No React, TypeScript or browser run was possible here (no installed packages). Only a text check of the stylesheet against the CSS assertions was done. The page has not been looked at in a browser.

## Tests to run

- `node --test tests/unified_workspace_home.test.mjs tests/role_dashboards.test.mjs tests/uiux_v22_shared_contract.test.mjs`
- `node --test tests/dashboards_diagnostics.test.mjs tests/doctor_dashboard.test.mjs tests/nurse_dashboard.test.mjs tests/office_dashboards.test.mjs tests/facility_zone_screens.test.mjs`
- Browser: `tests/workspace_recommendations.browser.mjs` (layout geometry at 320 to 1440), `tests/shared_navigation_usability.browser.mjs`, `tests/workspace_role_starts.browser.cjs` (it expects a 20px task label; the label was already 16px before this change and `workspace_recommendations` expects 16px), `tests/human_readable_workforce_routes.browser.mjs`, `tests/platform_shell_layout.browser.mjs`, `tests/real_clinical_screen_browser.mjs`, `tests/operations_return_focus.browser.mjs`.
- TypeScript check and web build.
- A look in the browser, English and French, at 1440, 1024 and 375 wide, for a procurement, mortuary and auditor sign-in and for `/platform`.
