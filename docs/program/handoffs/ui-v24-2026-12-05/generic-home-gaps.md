# Generic "My work" home: role quick actions and gaps (UI/UX v2.4)

Date: 5 December 2026. Worktree `Medicuria-int`. Nothing committed, pushed, built or deployed.
Follows `generic-role-home.md`. Source of the role actions: `MEDICURIA_FABLE_Master_UIUX_Design_v2.4.json` → `role_profiles` (R28–R61), "Quick actions".

## What changed

- `apps/web/lib/app-shell/role-dashboard.mjs` / `.d.mts`: new `ROLE_ACTIONS` (by work area) and `roleActions(statuses, workArea, loaded)`; texts `listsCalm` and `actions` (EN/FR).
- `ModuleHome.tsx`: on the generic home only (signed in, workforce, no role/diagnostics dashboard) the role's quick actions are the first row (`data-role-actions`, first button navy). The general starting tasks then sit under "More starting tasks" (actions already in the row are not repeated). With no role actions the page is unchanged.
- `RoleDashboard.tsx`: "Your work today" shows one quiet line "Nothing is waiting in your work lists." (`data-calm-lists`) when every shown list was read and is empty; the tiles and their Open links stay.
- No new request, endpoint, permission check or data. Visibility gate: a screen action shows only when its own module status is `available` or `check` (same as starting tasks); a programme page shows only after that page's existing probe read (`programmes-coverage`, `programmes-remittances`, `programmes-exceptions`) returned ready or empty.

## Per role

| Role (work area) | Quick actions now | Left out, why |
|---|---|---|
| Mortuary (M27) | Record intake (S02), Record transfer (S03), Review release (S04), Mortuary register (S01) | Panels storage capacity, identity pending, unclaimed, release requests: no existing read |
| Procurement (M21) | New requisition (S02), Review approvals (S03), Open purchase orders (S04), Match goods receipts (S05) | Pending approvals, delayed deliveries, match exceptions, supplier qualification counts: only `M21/items` exists |
| Stores (M22) | Receive goods (S02), Issue stock (S03), Count stock (S05), Stores inventory (S01) | Low stock, pending issues, count variance: no read |
| Facilities / biomedical (M23) | Open a fault (S03), Record maintenance (S04), Review return to service (S05), Asset register (S01) | Downtime, calibration, parts: no read (inspections and assets cards already exist) |
| Driver (M25) | Open assigned trip (S04), Review readiness (S03), Trip history and exceptions (S05) | "Next trip", receiver acknowledgement, vehicle position: no per-driver read |
| Dietitian (M26) | Review diet orders (S01), Submit a diet order (S02), Meal production plan (S03), Meal delivery (S04) | New restrictions, missed meals: no read |
| Auditor (M34) | Search evidence (S01), Open an event (S02), Review exports (S04), Retention holds (S05) | Integrity issues, legal holds counts: no read |
| Facility admin / approver (M29) | Review proposed changes (S04), Open facility configuration (S01), Open service catalogue (S03) | Admin and approver share M29, so one list; roster, downtime, procurement aggregates need new reads |
| IT admin (M40) | Investigate incidents (S02), Review backups (S03), Service health (S01), Open release plan (M39-S04, only if M39 is open) | Backup age, restore evidence panels: no read |
| Programmes coverage | Service-date coverage check, Pre-authorisation, Assisted enrolment (UHC pages), after the coverage read succeeds | "Review hospital analytics" is no longer the lead action (moves to More) |
| Programmes finance | Remittance matching, Payer receivables, Financing report (FIN pages), after the remittances read succeeds | Same |
| Both programmes | Exchange errors, after the exceptions read succeeds | Until a probe read returns, the old starting tasks show (reads are async) |

## Spec items still not done

- Main worklist table with columns, filters and 48px rows per role (needs row-level reads per role).
- Secondary task panels listed above: every one needs a new read; none invented.
- Quick actions across the full width above the 8/4 split: `tests/workspace_recommendations.browser.mjs` requires the overview level with the whole tasks section (unchanged layout: 8/4 when "At a glance" shows, otherwise full width).
- Roles not listed in the task (privacy M32, content M30, access M33, integration M35/M38, communications M37) have no role actions yet.

## Tests

- Added: `tests/role_dashboards.test.mjs` (catalogue/probe validity of every action, gate per status, programme probe gate, calm work lists), `tests/unified_workspace_home.test.mjs` (mortuary role row, analytics moved to More, denied and no-area cases).
- Run here: only an inline node check of `role-dashboard.mjs` (actions resolve to catalogue screens and probe cards, gating, EN/FR key parity) and `node --check` of both test files. Both test files need `react`/`typescript`, which are not installed in this worktree, so they were not run.

## Not verified

No React render, TypeScript check, web build or browser look. Run the tests listed in `generic-role-home.md` plus the two files above, and look at mortuary, procurement, auditor and programmes sign-ins in EN and FR at 1440 and 375.
