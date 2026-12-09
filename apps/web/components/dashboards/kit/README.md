# UI kit

The shared building blocks of every Medicuria screen. Import from `components/dashboards/kit` (`import {Panel,Button,StateMessage} from "../kit";`).

**Authority:** `docs/ui/UI_RULES.md`. It replaces every older UI manual. This guide only says how to follow it with the kit.

## Rules for screen code

1. Colours, type sizes, spacing, radii, icon sizes and control heights come only from the tokens in `apps/web/app/globals.css`. No hex or rgb values, no pixel font sizes.
2. Flat. No `box-shadow`, gradients or glow. Separate surfaces with a 1px `--border` and spacing. `--shadow-floating` is for menus and popovers only.
3. No dark-mode rules in a component. Dark mode changes the token values; your styles stay the same.
4. Use a kit component before writing a new one. If the kit lacks something, add it here, not in a screen.
5. Every label in English and French. Show people and patients by name, never an internal id.

## Tokens

Use the names in this table. `globals.css` also lists older names (`--subtle`, `--divider`, `--danger-fg`, `--danger-bg-v3`, `--radius`, `--radius-sm`, `--type-small`, `--control-height-touch` and others): they are aliases of these and should not be used in new code.

| Area | Tokens | Values (light) |
| --- | --- | --- |
| Surfaces | `--canvas` `--surface` `--surface-subtle` `--surface-hover` `--surface-pressed` `--overlay` | page, card, quiet band, row hover, row pressed, dialog backdrop |
| Text | `--text` `--muted` `--navy` `--link` | body, supporting, headings and outlined-button labels, links |
| Lines | `--border` `--border-strong` `--control-border` `--focus` | card edge, stronger divider, input and outlined-button edge, focus ring |
| Selected | `--selected-bg` `--selected-fg` | selected row, option or toggle |
| Action | `--action` `--action-hover` `--action-pressed` `--on-action` `--action-disabled` `--on-action-disabled` | primary button (set in `packages/ux-core/src/action-colors.css`) |
| Sidebar | `--sidebar-bg` `--sidebar-fg` `--sidebar-muted` `--nav-hover` `--nav-selected` `--nav-selected-fg` | navy panels; they stay navy in dark mode |
| Status | `--danger` `--warning` `--info` `--success` (text and fill), each with `-bg` and `-border`; `--neutral-fg` `--neutral-bg` `--neutral-border`; `--danger-hover` `--on-danger` | always with a word or an icon |
| Type | `--type-page-title` (28/36, phone `-mobile` 24/32), `--type-section-title` (20/28), `--type-card-title` (16/24), `--type-body` (16/24), `--type-helper` (14/20); line heights are the matching `--lh-*` | nothing smaller than helper |
| Spacing | `--space-1` … `--space-9` | 4, 8, 12, 16, 24, 32, 40, 48, 64 |
| Radius | `--radius-card` `--radius-control` `--radius-tag` | 8, 6, 4 |
| Icons | `--icon-sm` `--icon-md` `--icon-lg` `--icon-xl` | 16, 20 (default), 24, 32 |
| Sizes | `--control-height` `--badge-height` `--card-padding` `--card-gap` `--table-row-height` `--table-row-clinical` `--content-form-max` | 44 (every button, input, select and tab), 24, 16, 12, 48, 56, 960 |

Contrast, computed from the token values for light and dark: body text at least 9.7:1 on every surface; `--muted` at least 5.7:1; `--link` at least 6.3:1; status text on its `-bg` at least 5.6:1; `--on-action` on `--action` 12.6:1 (dark 5.2:1); sidebar text 12.6:1, on hover 9.9:1, on the selected item 5.5:1 (dark 17.6, 14.1, 6.4). A new pair must reach 4.5:1 for text and 3:1 for control edges.

## Buttons

One height (`--control-height`), one icon on the left, never two.

| Variant | Looks | Use | How |
| --- | --- | --- | --- |
| primary | filled | the one main action of the view | `<Button variant="primary">`, `FormActions`, or any `type="submit"` button |
| secondary | outlined | every other action: Refresh, Back, Cancel, filters | `<Button>` (the default) or a plain `<button type="button">` |
| quiet | text only | low-weight actions, panel header links | `<Button variant="quiet">`, `PanelAction` |
| danger | filled red | destructive actions, always behind `ConfirmDialog` | `<Button variant="danger">` |

`<Button icon={RefreshCw} onClick={load}>{t.refresh}</Button>`; with `href` it renders a link that looks the same. The classes behind it are global (`button-primary`, `button-secondary`, `button-quiet`, `button-danger`) for markup that cannot use the component.
A button without a class is secondary unless it submits a form. Do not give "Refresh" a filled style, and do not write a second primary.

## Components

| Component | Use |
| --- | --- |
| `DashboardGrid` | Page grid. Children with `span` 3/4/6/8/12: one column on a phone, two from 768px, the given span from 1200px. |
| `Panel` | Titled section with a real heading (`h2`, or `headingLevel={3}` when nested), optional `icon`, `description`, `action`, `tone="urgent"`. Always labelled by its title. |
| `PanelAction` | The quiet action in a panel header. |
| `Button` | See above. |
| `Badge` | A status word with a tone (`urgent`, `warning`, `good`, `info`, or none for neutral) and an optional `icon`. The word carries the meaning. |
| `StateMessage` | What a list shows instead of data. `loading`; `empty` (the read succeeded and nothing is waiting: quiet text, not an alarm); `unavailable` or `error` (the read failed: pass `onRetry` for a "Try again" button, never show zero); `denied` (not permitted); `login`. Each kind needs its own wording in `message`. |
| `TileList` + `StatTile` | Figures. Pass `value` only after a successful read, otherwise `state`. A tone always comes with `badge` words. |
| `WorklistTable` | Captioned table with `columns` and `rowKey`; rows become labelled blocks in a narrow container. Pass `state` instead of rows when not ready. A row tone needs a Badge column that says the same thing in words. |
| `PriorityList` | Short "do this next" list, one action per row. |
| `TabList` + `TabPanel` | Status filters as tabs with counts: `tabs={[{key,label,count,urgent}]}`, same `idPrefix` on both. Arrow keys, Home and End move between tabs. |
| `PatientBanner` | The one patient banner at the top of a task: `name`, `age`, `sex`, `identifier` (the hospital record number, never an internal id), `allergy` (`present` with a summary, `none`, or `unknown`), optional `location` and `action`. |
| `ConfirmDialog`, `useConfirmDialog`, `confirmAccessible` | Confirmation in a native dialog. Name the action in `title` and `confirmLabel`, pass `patientName` for clinical actions, `tone="danger"` for destructive ones. Focus opens on Cancel; Escape cancels. Never `window.confirm`. |
| `FormSection`, `Field`, `CheckField`, `RequiredNote`, `FormError`, `FormActions` | Forms, below. |
| `SearchFilterBar`, `PaginationBar`, `useFilteredPagination` | One search field, an optional filter, and paging for long lists. |
| `FacilityDateTimeInput`, `formatFacilityDateTime` and the other date helpers | Dates and times in the hospital's time zone. |
| `StaffPicker` | Pick a member of staff by name from the staff directory. |
| `RefreshNotice` + `useSafeVisibilityRefresh` | Tell the user new data may be available without discarding what they typed. |
| `StructuredInspector` | Shows a record as labelled values instead of raw JSON. |
| `RadialGauge`, `TrendChart`, `DistributionBar`, `QuickActionStrip`, `Meter` | Flat visuals. Every figure is also written as text. |
| `calculateNews2`, `calculatePews` | Score helpers for software and tests; not a source of clinical approval. |

The patient, encounter, ward, bed, triage-case and note pickers are in `components/shared-pickers/pickers.tsx`. Use them whenever a screen opens without a patient; do not write another picker.

## Forms

```tsx
<form className="form-stack" onSubmit={save} noValidate>
 <RequiredNote lang={lang}/>
 <FormSection legend={t.contact} columns={2}>
  <Field label={t.phone} lang={lang} required error={errors.phone}><input name="phone" value={phone} onChange={...}/></Field>
  <Field label={t.email} lang={lang} optional hint={t.emailHint}><input name="email" type="email" .../></Field>
  <FormError message={serverError}/>
  <FormActions primary={t.save} icon={<Save aria-hidden="true"/>} busy={saving} busyLabel={t.saving}
   secondary={<Button onClick={reset} icon={Undo2}>{t.cancel}</Button>}/>
 </FormSection>
</form>
```

- `Field` gives the control its visible label, the required mark (or "(optional)"), the hint and the inline error, linked with `aria-describedby` and `aria-invalid`. Keep the user's entries when an error is shown.
- `FormError` is the summary at the bottom of the section; field errors stay next to their fields.
- Long settings: one `FormSection` per topic, each with its own `FormActions`.
- `FormActions` puts the primary first; `sticky` keeps the bar in view on long forms.

## Opening a task in front of the page

Forms, edit panels and record details never open inline below their button. Use `InFrontDialog` (controlled) or `InFrontDisclosure` (a button plus its dialog, the drop-in for `<details><summary>…</summary>form</details>`):

```tsx
<InFrontDisclosure label={t.newDraft} icon={FilePlus2} title={t.newDraft} lang={lang}>
 <DraftForm/>   {/* call useInFrontClose().close() after a confirmed save */}
</InFrontDisclosure>

<InFrontDialog open={!!pending} onClose={()=>setPending(null)} title={t.reason} patient={{name,detail:ward}} lang={lang}>…</InFrontDialog>
```

- Native modal `<dialog>`: the page behind is inert and dimmed; Tab stays inside; focus returns to the trigger.
- Centred below the app top bar; a full-screen sheet at 600px and below with 48px controls. Header and footer stay pinned.
- Escape, the backdrop and the close button ask before throwing away typed input (an inline bar, never a second modal). `busy` blocks closing.
- Pass `patient` for every clinical task: the dialog covers the page's patient banner.
- Stay inline: safety banners and critical alerts, search and filter bars, show-more toggles, technical-detail disclosures and the screen's own main form.

## Accessibility that the kit already does

Focus ring (2px `--focus`) on every control; 44px targets; `role="status"` for states and `role="alert"` for errors; `aria-busy` while loading; tables with caption and column headers; tabs with roving focus; dialogs that trap focus and return it. Do not remove these in a screen style, and give every icon-only button an `aria-label`.

## Tests

`tests/kit_accessibility.test.mjs`, `tests/uiux_v22_shared_contract.test.mjs` and `tests/dashboard_visuals.test.mjs` read these files. Run them with `node --test <file>` after a change to the kit or the tokens.
