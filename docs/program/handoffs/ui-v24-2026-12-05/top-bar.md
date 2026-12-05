# Top bar: notification entry and profile menu (UI/UX v2.4, section 5 Header)

Date: 2026-12-05. Worktree: `Medicuria-int`. Not committed, not built, not browser-tested.

## Files changed

- `apps/web/components/app-shell/AppShell.tsx`
- `apps/web/components/app-shell/app-shell.module.css` (new rules appended at the end; no existing rule removed or edited)

## What changed

Signed-in header order is now: menu button (below 1200px), brand, hospital block, patient search, connection pill, then one tool group pushed to the right: EN, FR, bell, profile button, sign-out icon button.

1. **Notification entry.** A 44px square link with the lucide `Bell` icon, accessible name "Notifications" (EN and FR), `data-shell-notifications`. It opens the first M37 screen from `catalog.json` (`/workforce/notifications/notification-inbox`). It is rendered only when the user is signed in and `isNavigableStatus(state.statuses.M37)` is true. There is no count and no badge.
2. **Profile menu.** A native `<details data-shell-profile>` whose `<summary>` shows the user icon, the signed-in name (`state.user`) and a chevron; screen readers hear "Account menu: name" / "Menu du compte : nom". The panel contains:
   - "Signed in as **name**" and the hospital name, as plain text;
   - Preferences / Préférences, linking to shared screen G-S06;
   - Help / Aide, linking to shared screen G-S11;
   - the Workforce / Platform switch (the same `nav.spaces` element with the same `aria-label` and `aria-current`).
   It closes on Escape (focus returns to the summary), on a pointer press outside it, when focus moves outside it, on any shell link click and on route change. Summary and links are ordinary tab stops.
3. **Language.** EN and FR buttons are unchanged in markup and behaviour; at 1200px and wider they are 44px wide instead of 40px.
4. **Signed-out header** is unchanged: Workforce / Platform links in the bar, "Not signed in", EN/FR, Sign in.
5. The profile name is hidden below 768px (icon only) and limited to 14 characters wide between 1200px and 1439px so the bar stays on one row at 1280px. The full name is always inside the menu.

No new API calls, no storage, nothing added to URLs.

## Kept for tests

- **Sign out is still a visible button in the header, not a menu item.** This differs from the requested design. Two browser tests need a visible button with the accessible name "Sign out" / "Se déconnecter" in the header without opening anything: `tests/e2e_staff_work_area.cjs` (the `signIn` helper used by the M10 and M24 audits waits for it) and `tests/shared_ux_states.browser.mjs` (expects exactly one). It is now a 44px icon button (lucide `LogOut`, `aria-label` and `title`, `data-shell-signout`) next to the profile button, using the existing `signOut` handler and the existing error message. To move it into the menu later, both tests must first open `[data-shell-profile] > summary`.
- **Workforce / Platform links stay inside `header nav`.** `tests/e2e_wire_platform_browser.cjs` looks for `header nav a[href="/platform"]` and already opens a closed `<details>` ancestor, which is why the menu is a native `<details>`.
- "Signed in as" / "Connecté en tant que" is still in the markup (inside the menu). No test was found that asserts it.
- All existing `data-*` attributes, `aria-label`s, the role menu, sidebar, focus handling, navigation intents, Ctrl+K, session refresh and sign-out logic are untouched. The `.who`, `.avatar`, `.signout` and `.spaces` CSS rules remain; `.who` is now used only when signed out.

## Not done from the specification header list, and why

- **Verified role and department/ward:** not shown. `ShellState` carries the display name, facility and module statuses only; no verified role or assignment reaches the shell. The hospital block still shows hospital name plus the current work area.
- **Shift:** not shown. No shift source exists in the shell state.
- **Lock:** not added. No lock feature exists; G-S07 is a screen, not a working lock action.
- **Local service and dependency status:** only the existing browser online/offline pill. No local-cell, identity-service or dependent-service status is wired to the shell.
- **Unread notification count:** none. No count source is wired, and an invented number is forbidden.
- **Authorized global search:** unchanged; it remains the patient search link to M01.

## Tests

Run and passing here (no React needed): `node --test tests/app_shell_web.test.mjs tests/navigation_contract_p03.test.mjs` gives 17/17.

A syntax-only check of `AppShell.tsx` with a global TypeScript 7.0.2 reported no syntax errors; type checking was not possible without `node_modules`.

Still to run where dependencies are installed:

- `tests/unified_workspace_navigation.test.mjs`, `tests/platform_shell_layout.test.mjs`, `tests/uiux_v22_shared_contract.test.mjs`, `tests/auth_navigation_recovery.test.mjs`
- browser: `tests/shared_ux_states.browser.mjs`, `tests/shared_shell_tablet_accessibility.browser.mjs`, `tests/platform_shell_layout.browser.mjs`, `tests/e2e_wire_platform_browser.cjs`, the `e2e_nav_*.cjs` set, and the M10/M24 audits that use `tests/e2e_staff_work_area.cjs`
- the web type check and build

Known before this change, not caused by it: `tests/unified_workspace_navigation.test.mjs` forbids `text-overflow:ellipsis` in `app-shell.module.css`, and the existing `.search span` rule already contains it. That assertion is expected to fail until the rule or the test is changed. The new CSS adds no ellipsis, hex colour, gradient or shadow.

## To check by eye

- One row at 1280px with a long hospital name and a long French user name.
- Menu position on a phone (it is anchored to the right edge of the profile button).
- Whether an icon-only sign-out is acceptable to the owner, or whether the tests should be updated so it can move into the menu.
