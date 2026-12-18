# Integrator guide (all drawings)

For an agent or developer building these screens in another framework.

1. Open the drawing in a browser. It is the specification; do not redesign it.
2. Copy `<drawing>.theme.css` into the new project's global stylesheet. Keep the class names; write components that emit them.
3. Keep the page skeleton: top bar (`header.top`), sidebar (`nav#side`), content (`main#main`), phone bar (`nav#mbar`), dialog (`#veil` > `#box`), toast (`#toast`). Drawings 1 to 6 name their shell differently: inspect the file.
4. Build the shared parts once: button (primary, secondary, with icon), card, page heading, list table (`table.list-rows`), search with chips and sort, status pill, form dialog, settings page (`.su-*`), document preview with letterhead (`0-letterhead.html`), tabs, timeline, bar chart.
5. Then build screens from `<drawing>.INTEGRATION.md`, ticking its checklist.
6. Icons: copy the SVG or the named icon. The Medicuria app itself uses Lucide: in that codebase use the Lucide icon of the same meaning.
7. The script inside a drawing is sample behaviour with sample data. Rebuild rules on the server from the module specification; never ship the sample values.
8. Words: take English and French from the drawing (switch language bottom left) into the app's translation files.
9. Done means: every checklist line ticked in the real application, and the two compared side by side at desktop and phone width.

## Logos and seals

| File | Where it goes |
|---|---|
| `MEDICURIA-Blue-Black.svg` (or `.png`) | Product logo on light backgrounds: top bar, headers |
| `MEDICURIA-White.svg` (or `.png`) | Product logo on navy: sidebar, navy phone bar |
| `MEDICURIA-Navy.webp` | Round product mark where there is no room for the full logo (phone width) |
| `MEDICURIA-Douala-CM.webp` | Seal on documents, stamps and the sign-in and lock screens of this hospital |
| `MEDICURIA-White.webp` | Round white mark for dark backgrounds |

The hospital seal is a setting (one upload per hospital); `DOUALA-CM` belongs to Padre Pio only. Do not recolour, stretch or redraw the marks.

## Visual rules added 17 December 2026
The `.theme.css` files and the older parts of the `.INTEGRATION.md` files predate these. Where they differ, the drawing as it opens today wins. CSS is in `SHARED-STYLE.css`.

| Rule | Applies to |
|---|---|
| One meaning per colour; urgent and critical red (`COLOURS.md`). The app takes the colour from the stored status, not from the word | All workspaces |
| Urgent rows: thin, even red edge. No thick side strips | All workspaces |
| Hospital seal behind the home screen, cards as flat glass; not on inner pages or print. The seal is the facility setting; keep text at WCAG AA | All workspaces with a home screen (account recovery has none) |
| Consult buttons solid sidebar navy | Doctor |
| 1.5px navy edge on every patient row and side-panel patient card; no heavy edge on the list box | Drawn in Doctor only; ask the owner before extending |
| Column headings bold sidebar navy, on one line | Drawn in Doctor only; ask the owner before extending |
| Button, tab and card sizes; underlined screen tabs, filter chips | Doctor (`2-doctor.HANDOVER.md`) |

The `<style id="mc-...">` and `<script id="mc-...">` blocks near the end of a drawing are how these were layered on for preview. Copy the look, not the scripts.

## Not proven in the drawings
Printing on paper; real phones and narrow widths after the 17 December changes; accessibility and contrast over the seal; French proofreading (the newest doctor headings and buttons are English only); every button on every record. Sample totals on reports do not all match their lists.

