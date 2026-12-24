# Medicuria UI rules

> **Older document.** Parts of it are wrong now. For the interface rules, which win over this page, read [03-ui.md](../spec/03-ui.md).

These rules replace every earlier UI/UX manual and specification. Where an older document disagrees, this file wins.
They describe defaults only: anything a hospital may reasonably want different (labels of work areas, which steps are required,
limits, reason codes, queue order, documents) is a setting in the admin panel, never a constant in a screen.

## 1. One shell

1. One sidebar. A signed-in role sees its role menu on every page, home and inner pages alike. The menu never swaps to a different tree when a link is clicked.
2. The open menu group lists its pages underneath it. The current page is marked with `aria-current="page"` and is readable: selected text meets 4.5:1 contrast on its background.
3. The top bar shows the hospital work area, patient search, connection state, language, notifications, the signed-in person and sign out. Nothing else.
4. Every page uses one frame: breadcrumb, one visible `h1`, an optional one-line description, then page actions on the right. Same padding on home pages and inner pages.
5. The browser tab title, the `h1` and the sidebar label for a page say the same thing.

## 2. One home per role

1. A role has exactly one home page ("My work"). There is no second dashboard, overview or module landing page showing the same lists.
2. A home page shows, in this order: what needs attention now, the role's main worklist, then secondary lists. A list or count appears once.
3. Home pages do not repeat sidebar links as buttons, and the sidebar does not repeat page actions. At most three page actions; the first is the primary.
4. A count of zero is shown as a quiet "nothing waiting", not as an alarm. A list that failed to load says so and offers "Try again"; it never shows zero.

## 3. Worklists and patient context

1. A worklist loads when the page opens and refreshes itself. No "Load" button is needed to see the work. Filters apply as they change.
2. Status filters are tabs with counts. Search is one field. Rows are sorted most urgent first, then longest waiting.
3. Opening a row carries the patient and encounter with it. A screen reached from a row never asks the user to search for the same patient again.
4. When a screen is opened without a patient, it shows one shared patient picker (name or record number, then pick) — the same component everywhere.
5. The selected patient is shown in one patient banner at the top of the task: name, age, sex, record number, allergies flag.
6. People are shown by name. Internal identifiers (UUIDs, module or screen codes, enum names in capitals) are never shown to staff.

## 4. Look

1. Flat. No shadows, gradients, bevels or raised edges. Surfaces are separated by a 1px border and spacing.
2. Colours, type sizes, spacing, radii, icon sizes and control heights come only from the tokens in `apps/web/app/globals.css`. No literal colours or pixel sizes in component styles.
3. Type scale: page title, section title, card title, body, helper. Nothing smaller than the helper size.
4. Buttons: one primary per view (filled), secondary (outlined), quiet (text), danger. Same height everywhere. Every button and every menu item has an icon on the left; a button has one icon, never two.
5. Status uses a badge with a word and a colour; colour is never the only signal.
6. Dark mode and light mode use the same tokens; no screen sets its own dark colours.

## 5. Forms

1. Every field has a visible label. Required fields are marked; optional fields say "(optional)".
2. Long settings are split into titled sections with their own save, not one page-long form.
3. Errors appear next to the field and in a summary; the user's entries are kept.
4. Destructive or clinical-commit actions ask for confirmation in a dialog that names the patient and the action.
5. Dates and times are shown in the hospital's time zone and format from the hospital profile.

## 6. Words

1. Plain hospital language in English and French. No system words on staff screens: "server", "cell", "authorized record", "proxy", "payload", "scope".
2. A message says what happened and what to do next. Empty, loading, error and not-permitted states each have their own wording.
3. A function the hospital has not switched on is hidden from the menu for staff, and shown to administrators with a link to the setting that enables it.

## 7. Access, quality

1. WCAG 2.2 AA: keyboard reachable, visible focus, labelled controls, 24px minimum targets (44px on touch), no horizontal scroll at 320px.
2. Works at 1440, 1024, 768 and 375 wide. Tables become stacked rows on narrow screens.
3. No dead code: a component, style class, route or text key that nothing uses is deleted, not kept "for later".
4. A screen is finished only when it has been looked at in a browser signed in as the role that uses it.
