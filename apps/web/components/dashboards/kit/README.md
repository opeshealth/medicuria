# Dashboard kit

Shared building blocks for the role dashboards in `apps/web/components/dashboards/<area>/`.
Import from `../kit` (`import {Panel,StatTile,...} from "../kit";`).

All colours, borders and radii come from the tokens in `apps/web/app/globals.css`
(`--navy`, `--text`, `--muted`, `--surface`, `--subtle`, `--border`, `--border-strong`, `--focus`, `--link`,
`--danger`/`--danger-bg`, `--warning`/`--warning-bg`, `--success`/`--success-bg`, `--info`/`--info-bg`, `--radius`, `--radius-sm`).
Do not add hex colours, shadows, gradients or typography outside the v2.2 scale: 16px body/clinical values, 14px labels/help/table text, 12px noncritical metadata only.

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

StatTile navigation uses a visible, named link after its values. The card surface is not clickable. Native confirmation dialogs use `lib/ui/dialog.ts` to keep Tab within visible controls; focus the safe action after opening.
