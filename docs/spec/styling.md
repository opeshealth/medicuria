# Medicuria: the master styling document
**ID:** MED-STYLE-004 | **Version:** 4.0 | **Date:** 2026-12-28

## 1. Authority and scope
This is the one styling document of Medicuria. It applies to every desk, job, page, dialog and list. No desk has its own colours, sizes, sidebar or buttons. The values live as tokens in `apps/web/app/globals.css`; this page states the rules and names the tokens. A style sheet uses the tokens, never a literal colour or size. Where this page and a token differ, correct both in the same change. The owner's words (latest: 28 December 2026) and [03-ui.md](03-ui.md) win over this page. The approved drawings decide the layout of a screen; this page decides the look of every button, list, title, icon and sidebar on it.

`tests/one_button_look.test.mjs` fails when a token of this page is missing, when the shared button rules stop using the tokens, when a gradient appears in a style sheet, or when this page no longer states a rule.

## 2. Colours: one palette
Flat. No gradients, no shadows, no glow, no blur, no bevels. Borders are 1px. Every colour of meaning is shown with a word or an icon, never by colour alone.

| Use | Token | Light value |
|---|---|---|
| Page background | `--canvas` | #F7F5F0 |
| Card, field, outlined button | `--surface` | #FFFFFF |
| Quiet band, row hover | `--surface-subtle`, `--surface-hover` | #F3F5F7, #F5F7FA |
| Text | `--text` | #172B4D |
| Supporting text | `--muted` | #526174 |
| **Main action: fill of every filled button** | `--action` | **#073656** |
| Words and icon on a filled button | `--on-action` | #FFFFFF |
| Filled button under the pointer, pressed | `--action-hover`, `--action-pressed` | #104766, #092C46 |
| Headings, outlined-button words | `--navy` | #073656 |
| **Link** | `--link` | #073656, underlined. There is no separate link blue |
| Sidebar and top of the shell | `--sidebar-bg`, `--sidebar-fg` | #073656, #FFFFFF |
| **Current sidebar item** | `--nav-active` | **#14667F** (rgb 20, 102, 127): the only second blue |
| Card edge, divider | `--border` | #D9E0E7 |
| Field and outlined-button edge | `--control-border` | #64748B |
| Focus ring | `--focus` | #1664D4, 2px, 2px away |
| Selected row or option | `--selected-bg`, `--selected-fg` | #E8F0FE, #073656 |
| Delete, cancel, destructive; critical | `--danger`, `--danger-bg`, `--danger-border` | #B42318, #FDECEC, #C47B7B |
| Warning | `--warning`, `--warning-bg`, `--warning-border` | #854D0E, #FFF4D6, #B28A48 |
| Information | `--info`, `--info-bg`, `--info-border` | #174EA6, #EAF2FF, #759BC6 |
| Success | `--success`, `--success-bg`, `--success-border` | #166534, #E8F5EC, #72A483 |
| Not live, neutral | `--neutral-fg`, `--neutral-bg`, `--neutral-border` | #475569, #EDF1F5, #8897A8 |

The blues of the platform are two: #073656 and #14667F. The focus ring and the information status are not action colours. A hospital may pick another shade for a meaning (urgent, below zero, not live) in the control panel; the tokens carry it to screens and papers together. The dark theme overrides the same token names in the dark block of `globals.css` and is a preview.

## 3. Type
One font: `--font-ui` (Inter, bundled; no network font). Codes and figures use tabular figures, not another font.

| Text | Token | Size / line / weight |
|---|---|---|
| **Page title** (one `h1` per page) | `--type-page-title`, `--weight-title` | **28px / 36px / 600** |
| Section title | `--type-section-title` | 20px / 28px / 600 |
| Card title | `--type-card-title` | 16px / 24px / 600 |
| Body, table, field | `--type-body` | 16px / 24px / 400 |
| Label, helper | `--type-helper` | 14px / 20px (label 500) |
| **Button words** | `--weight-button` | **weight 600** |

Sentence case everywhere ("Quick actions", never "Quick Actions"). Nothing is smaller than 12px on a screen.

## 4. Sizes and shape
- **Two control heights on a desktop:** 44px (`--control-height`) for every button, field, select and tab; 32px (`--control-height-row`) for a button inside a list row. On a phone and at the bedside both are 48px (`--control-height-bedside`).
- **Radius 6px for buttons and cards:** `--radius-control` and `--radius-card` (dialogs too). A badge is 4px (`--radius-tag`). **A filter chip is the only round shape** (`--radius-chip`); an avatar is a circle.
- Spacing scale `--space-0` to `--space-9`: 0, 4, 8, 12, 16, 24, 32, 40, 48, 64.
- Card padding 16px (`--card-padding`), gap 12px (`--card-gap`).

## 5. Buttons: one look
The cashier's "Take payment" is the reference.

| Kind | Look | Used for |
|---|---|---|
| **Filled** | fill `--action` (#073656), words and icon `--on-action` (white), 1px edge of the same colour | Every main action, and **every action in a list row**: Open, Ticket, Call, Consult, Triage, Authorise, Requisition, Take payment |
| **Outlined** | fill `--surface`, words `--navy`, 1px `--control-border` | Cancel, back, print, export, refresh, filters: every second action. One outlined look |
| **Red** | fill `--danger` with `--on-danger` words (or a red outline for a small one) | Delete, cancel a record, and other destructive actions **only**. A confirmation that destroys nothing ("Sign discharge") is filled, not red |
| Quiet | words only, `--link` | A text action inside a sentence or a card foot |

Every button: height 44px (32px in a row), radius 6px, words at weight 600, one icon on the left, 8px from the words. A view has one filled main action outside its lists. A row button shows its word, **never wraps and never shrinks** (`white-space:nowrap`; it keeps the width of its words), and the cell that holds it keeps its width.

Classes: `.button-primary` (filled), `.button-secondary` (outlined), `.button-danger` (red), `.button-quiet`, `.button-open`. The drawn pages' `.b`, `.sm` and `.btn` (with `.p` for filled, `.r` for red) are held to the same look by the ONE LOOK block at the end of `globals.css`. A new screen uses the `.button-*` classes and adds no button colours, heights or radii of its own.

## 6. Icons
Lucide only, **one stroke width** (`--icon-stroke`, 2), the colour of the words beside it. **18px inside a 44px button (`--icon-button`), 14px inside a row button (`--icon-button-row`).** Elsewhere: 16px in dense text (`--icon-sm`), 20px in menus and tables (`--icon-md`), 24px page level (`--icon-lg`), 32px empty state (`--icon-xl`), 21px in the sidebar (`--sidebar-icon`). Every navigation item and action has an icon. An icon is never stretched.

## 7. Lists: one list look
**The model is the notifications list** (`/workforce/notifications/notification-detail-and-acknowledgement`). Every list of the platform (patients, staff, stock, laboratory tests, orders, bills) looks exactly like it and is `table.list-rows` inside `.list-rows-wrap`:

- **Row:** each row is its own strip with a 1px edge in `--navy`, radius `--radius-card` (6px), white (`--surface`), at least 44px high (`--list-row-height`), 8px to the next row. Under the pointer it is `--surface-hover`. A row that tells a state (urgent, critical, handed over, selected) keeps the edge colour of that state.
- **Header row:** no fill and no line; each column name in 14px / 700 `--navy`, with its 16px icon before the name where the list gives one, in one line (never broken).
- **First column:** the title in weight 600 or bold (`td[data-primary]`, or a `b`), and a second line under it in `--muted` 14px (a `small` after the title).
- **Other columns:** plain 14px text; a time in tabular figures (`td[data-time]`); a status as a badge with its word.
- **Last column:** the row action, a **filled** 32px button (#073656, white words, a 14px icon) with its word (`td[data-action]`, or a `[data-row-actions]` group with 8px between its buttons). The cell is as wide as its buttons and never gives way.

A cell breaks between words, never inside one. The list takes the full width of its card or page; if a window is too small for it, its frame (`.list-rows-wrap`) scrolls, never the page. Search, filter chips, the counter and Export / Print stand in the same place on every list. Below 768px each row becomes a labelled card. A new list adds no table style of its own; a table of figures inside a printed paper is not a list and keeps the style of the paper.

**An older table whose style sheet is a CSS module** (`.table`, `.opsTable` of the workbenches) takes the same look without a change to its screen: its class has `composes:list-look from global`, and `table.list-look` (the ONE LIST block of `globals.css`) gives the row strips, the navy header, the bold first cell and the filled row button on a screen of 768px and wider. Below 768px and on paper such a table keeps the rules of its module, because its cells have no `data-label` for the phone cards. `list-look` is for these older tables only; a list that is written or rewritten is `table.list-rows`. `tests/one_list_shared_kits.test.mjs` names the modules that have it. In both kinds of list a button that carries no class, or the outlined class of `shared-pickers/actions.module.css`, is filled and 32px high in a row.

## 8. Shell: one sidebar and one top bar
**Sidebar: one on every desk.** The same sidebar for every job and every area (the desks, pharmacy, laboratory, HR, the control panel, the platform pages), with no variant for a job, a language or a drawing set. It is `components/app-shell`; no page draws its own, and no other style sheet styles it.

| Part | Rule | Token |
|---|---|---|
| Background, words | #073656, white | `--sidebar-bg`, `--sidebar-fg` |
| Width | 254px; 204px from 1024 to 1279px | `--sidebar-width`, `--sidebar-width-laptop` |
| Row | 36px high, **one line of words**: a name too long for the column ends in "…" and is whole in the title of the link. A row is never two lines high | `--sidebar-item-height` |
| Between two rows | 1px, the same in every menu | `--sidebar-item-gap` |
| Between two groups | 12px above a group that has a heading; a group without a heading follows at the row gap | `--sidebar-section-gap` |
| Group heading | 12px bold capitals in `--nav-section-text` over a 1px `--nav-section-rule` | |
| Icon and gap | 21px icon, 13px to the words (10px on the 204px sidebar) | `--sidebar-icon`, `--sidebar-icon-gap` |
| Words | 15.5px / 19px at weight 500 | |
| Current row, row under the pointer | fill `--nav-active` (#14667F), radius 6px; the current row bold | `--nav-active` |
| Count on a row | one red badge at the right end of the row, for every kind of count | |

The gaps a drawing gave to single rows or groups of one job are not read: the rhythm is the same on every desk. Which groups and headings a job has is the content of its menu, not a style. A menu of sections inside a page (the settings of the control panel, a set-up page) is a white card in the page and is not a second sidebar.

**Top bar.** One top bar, white with a 1px `--border` under it. One page background, `--canvas`.

## 8a. Desktop widths
**The platform must never look clean on one screen and dirty on another.** One layout serves every desktop from **1280px** (the smallest supported desktop width) through 1366, 1440, 1600 and 1920 to 2560px; 1024 to 1279px keeps the 204px sidebar and the same rules.

- **The page takes the room.** The content column of the shell has no maximum width: it is the window less the sidebar, with the same 24px (`--page-gutter`) on both sides at every width. A page root sets no pixel maximum; a dashboard or work page that needs a name for its width uses `--content-dashboard-max`, which is no limit on a desktop. No page is a fixed island beside an empty half.
- **What keeps a limit on purpose:** a line of running text (`--content-reading-max`, 760px), a long text field (`--content-form-max`, 960px), a dialog, a drawer, a printed paper, the sign-in gate, and a single small form card (`.cx-card.narrow` of the drawings).
- **Lists** take the full width of their card or page (section 7). Columns are as wide as their words need; the header and the row buttons stay in one line; the frame scrolls, never the page, if a window is too small.
- **Forms** stand in columns: `repeat(auto-fill, minmax(min(100%, var(--field-min)), 1fr))` with `--field-min` 300px, so a field is 300 to about 460px wide, a wide screen shows more columns, and a short form does not stretch two fields across the screen. A note, a table, a group of boxes, a long text and the buttons take the whole row. The `.form-section` of the kit does this by itself; another form uses `.field-grid`. Never one full-width field per row on a wide screen, and never a column narrower than its control.
- **Cards and tiles** fill the row: `.auto-grid`, or `repeat(auto-fit, minmax(min(100%, var(--card-min)), 1fr))` with `--card-min` 280px. No fixed number of columns that leaves a hole at 1920px or squeezes at 1280px; two cards side by side give way to one column where the second would be narrower than its content.
- **Buttons** never break inside themselves on a desktop. A row of actions (`.actions`, `.button-row`, `.form-actions`, `.cx-acts` and `.cx-row` of the drawings) wraps between buttons with 8px between them in both directions, and no button in it is squeezed.
- **A settings row** is the words on the left and the control on the right (200 to 320px); a settings panel without a menu of sections beside it has one column.
- Inside a card or panel use a container query or a wrapping grid, not the window width: the sidebar already takes part of the window.
- **A home drawn on a fixed page is not zoomed to the window.** The laboratory and pharmacy homes (`lab-home.module.css`, `pharmacy-home.module.css`) were 1242px and 1378px canvases scaled to the width; from 1200px their cards now stand in a grid (16 and 24 columns) that takes the width of the home, at the drawn type sizes. A container query on the home decides the rows: the drawn rows where the home is wide enough (1180px for the laboratory, 1280px for the pharmacy), whole-row cards and pairs where it is narrower (a 1280px window beside the sidebar). No card has a pixel width or place; lists scroll inside their cards. `tests/lab_pharmacy_home_fluid.test.mjs` holds this.

`tests/desktop_widths_one_layout.test.mjs` fails when one of these shared rules is missing or when the content column of the shell gets a maximum width.

## 9. Dates and numbers
**One date format: DD/MM/YYYY HH:mm** (28/12/2026 05:23), 24-hour, in the hospital's time zone (setting; default Africa/Douala). A date alone is DD/MM/YYYY. A date, a time or both are typed in one box, `components/ui/DateInput.tsx` (`date`, `time`, `datetime-local`), in the hospital's date format and 12 or 24 hours; never the browser's own box. Never 2026-12-28 05:19 and never "25 Dec 19:23" on a screen or a paper. Amounts and codes use tabular figures.

## 10. Forms, dialogs and states
Label above the field, 8px between them; fields in readable columns (section 8a); a required field is marked; an error is told in words beside the field, with the red edge. The field names those words (`aria-describedby`) and is marked `aria-invalid`. The edge of a field and of a search box is `--control-border`, never `--border-strong` (1.5:1). A search box whose field hides its own focus ring shows the ring on its frame. Dialogs: radius 6px, 1px edge, `--overlay` behind, no shadow; the buttons at the foot, the main action last. An action that no button brings back (retire, withdraw, cancel, close) asks first with `confirmEnding` (`components/ui/confirm-ending.ts`): what it is, and what stops working. Every screen has its loading, empty, error, no-permission and offline states, each with words. Every visible text is in English and French; WCAG 2.2 AA.

## 11. Release checks for every screen
1. Looked at in the browser, in English and French, at 2560, 1920, 1600, 1440, 1366, 1280 and 1024px wide (the phone widths belong to the phone app): no sideways scroll, nothing cut, no words broken inside a button.
2. Computed values agree with this page: button fill and words, heights 44 and 32, radius 6, weight 600, icon 18 and 14, title 28 / 600, link colour, date format.
3. Keyboard: every control reachable, the focus ring visible, nothing hidden under the bar.
4. Normal, hover, focus, pressed, disabled, loading, empty, error, long text and no-permission states seen.
5. A CI run or a rendered page is not clinical approval.

## 12. How a style is changed
Change the token in `globals.css` and this page together. Do not add a second token for a value that has one, a second component library or a desk's own override. The drawn sheets in `apps/web/styles/drawn` are generated from the drawings by `tools/scope-drawing-css.mjs` and are not edited by hand: what the look needs from them is in the ONE LOOK block of `globals.css`, which carries more weight than they do. An element that must keep its own look for a stated reason carries `data-own-look`.

## 13. What is not yet held by the style sheets
Kept on the goal page and in the pull request, not here.
