# Dashboard kit

Shared building blocks for the role dashboards in `apps/web/components/dashboards/<area>/`.
Import from `../kit` (`import {Panel,StatTile,...} from "../kit";`).

**Styling authority:** `docs/authority/MEDICURIA_Master_Styling_v3.0.md`. Every screen follows it through the CSS variables
in `apps/web/app/globals.css` (`:root`, v3.0 block). Older names (`--navy`, `--muted`, `--border`, `--radius`, `--radius-sm`) stay as aliases.
No hex colours, shadows (except floating menus/dialogs: `--shadow-floating`), gradients, glow or off-scale sizes in screen code.

## The one scale

| Area | Tokens | Values |
| --- | --- | --- |
| Type | `--type-page-title` / `--type-section-title` / `--type-card-title` / `--type-body` / `--type-label` / `--type-helper` / `--type-meta` / `--type-kpi` | 28/36 (24/32 phone) 600, 20/28 600, 16/24 600, 16/24, 14/20 500, 13/20, 12/18, 28/36 600 |
| Spacing | `--space-0` ... `--space-9` | 0, 4, 8, 12, 16, 24, 32, 40, 48, 64 |
| Radius | `--radius-control` / `--radius-card` / `--radius-dialog` / `--radius-tag` | 6, 8, 8, 4 |
| Icons (lucide, stroke 2) | `--icon-sm` / `--icon-table` / `--icon-md` / `--icon-lg` / `--icon-xl` | 16, 18, 20 (default), 24, 32 |
| Controls | `--control-height` / `-small` / `-touch`, `--tab-height` | 44, 36 (dense desktop only), 48, 44 |
| Cards | `.card`, `.card-compact`, `--card-padding`, `--card-gap` | white, 1px `--divider`, 8px radius, 16 padding (12 compact), 12 gap |
| Tables | `--table-head-height` / `--table-row-height` / `--table-row-clinical` | 44, 48, 56 |
| Width | `--content-form-max` / `--content-reading-max` / `.content-list` | 960, 760, full width |
| Layers | `--z-sticky` ... `--z-tooltip` | 10, 30, 40, 50, 60, 70, 80, 90 |

Generic classes in `globals.css`: `.card`, `.card-compact`, `.kpi-grid`, `.actions`, `.button`, `.tabs` (underline, 44px), `.page-title`,
`.section-title`, `.card-title`, `.text-small`, `.text-helper`, `.content-form`, `.content-reading`, `.content-list`, `.icon-sm|md|lg|xl`.

| Component | Use |
| --- | --- |
| `DashboardGrid` | Page grid. Children with `span` 3/4/6/8/12: one column on a phone, two from 768px, the given span from 1200px. |
| `Panel` | Titled section (`h2` by default, `headingLevel={3}` when nested). Optional `icon`, `description`, `action`, `tone="urgent"`, `span`. |
| `PanelAction` | Secondary link/button for a panel header, e.g. Refresh or Open full list. |
| `TileList` + `StatTile` | Figures. Pass `value` only after a successful read; otherwise pass `state`. `tone` = urgent/warning/good/info and always pair it with `badge` text. |
| `Badge` | Short status words with a tone. |
| `WorklistTable` | Captioned table with `columns` (`render`, `numeric`) and `rowTone`. Scrolls in its frame; with `stackOnPhone` (default) rows become labelled blocks in containers under 520px. Pass `clinical` for 16px values and `state` instead of rows when not ready. |
| `StateMessage` | `loading`, `empty`, `unavailable`, `error`, `denied`, `login`. Each has its own icon and words. `empty` means a successful read with nothing waiting; a failed read is never shown as empty or zero. |

Rules kept from the generic `RoleDashboard`: urgent first, then quick actions, then work lists, then statistics (UIUX v2.2);
EN and FR text for every label; focus outlines come from the kit (2px `--focus`); targets at least 44px, 48px on mobile.

## Forms

`FormSection` (fieldset + legend, `columns={2}` for two columns when two 280px fields fit their container), `Field` (label, `required` marker with EN/FR words for screen readers,
`hint`, inline `error`, all wired by `aria-describedby`), `FormError` (server error kept in the form, `role="alert"`) and `FormActions`
(primary first in DOM and visual order; `busy` disables and sets `aria-busy`). The same classes (`form-section`, `field`, `form-actions`,
`button-secondary`, `button-danger`) are global in `globals.css` for forms that are not React-composed.
Also `CheckField` (checkbox row with error), `RequiredNote`, `FormSection note`, `FormActions icon`, and `<form className="form-stack">` to space whole sections at the 960px form width.

StatTile navigation uses a visible, named link after its values. The card surface is not clickable. Native confirmation dialogs use `lib/ui/dialog.ts` to keep Tab within visible controls; focus the safe action after opening.
