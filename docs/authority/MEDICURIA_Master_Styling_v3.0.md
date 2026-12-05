# MEDICURIA — Master Styling Specification
**ID:** MED-STYLE-003 | **Version:** 3.0 | **Date:** 2026-12-05

## 1. Authority and scope
This is the single visual implementation contract for MEDICURIA Integrated Hospital Information System. It supersedes conflicting styling instructions, not functional requirements. Preserve the Warm Clinical identity, existing workflows, navigation semantics, permissions and clinical data. Apply to every route, role, module, modal, printable preview and state. No new branding, arbitrary local tokens or decorative dashboard redesigns. Values are CSS pixels unless stated. Use logical CSS properties; support English and French. Exact geometry below is normative; content-dependent heights are minimums, never clipping limits. Existing approved clinical meaning takes precedence over decorative styling.

## 2. Mandatory color tokens
Use semantic CSS variables, not literal colors in feature components. Light theme is the reference. Dark theme only if supported end-to-end; do not auto-invert or ship a partial dark theme. No gradients, glow, glassmorphism, blur, neon, colored shadows, translucent content surfaces, decorative color blocks or random chart palettes.

| Token | Light | Dark |
|---|---|---|
| canvas | #F7F5F0 | #111827 |
| surface | #FFFFFF | #1B2533 |
| surface-subtle | #F3F5F7 | #243244 |
| text | #172B4D | #F1F5F9 |
| secondary | #475569 | #CBD5E1 |
| muted | #526174 | #A9B8CA |
| brand | #073656 | #073656 |
| on-brand | #FFFFFF | #FFFFFF |
| action | #073656 | #B8D9F2 |
| on-action | #FFFFFF | #10263A |
| action-hover | #0D456A | #D0E7F8 |
| focus | #1664D4 | #93C5FD |
| divider | #D9E0E7 | #3C4B5E |
| control-border | #77879A | #8293A8 |
| selected | #E7F0F7 | #293E53 |
| selected-text | #073656 | #E2F0FC |
| disabled-bg | #E9EDF1 | #303B49 |
| disabled-text | #526174 | #A9B8CA |
| overlay | rgba(15,23,42,.48) | rgba(0,0,0,.60) |

Status tokens are paired foreground/background/border. Icons use foreground. Never put white text on a pale status background.

| Status | Light fg / bg / border | Dark fg / bg / border |
|---|---|---|
| info | #174B83 / #EAF2FB / #759BC6 | #C5E1FF / #20374F / #759BC6 |
| success | #166534 / #EAF6ED / #72A483 | #B8E8C8 / #203D30 / #72A483 |
| warning | #854D0E / #FFF4D8 / #B28A48 | #FFE0A0 / #44351D / #C6A15B |
| danger | #991B1B / #FDECEC / #C47B7B | #FFCACA / #492A31 / #D68E8E |
| neutral | #475569 / #EDF1F5 / #8897A8 | #D4DEEA / #303D4D / #8897A8 |

Destructive button: #991B1B on white text in light; #FFCACA on #492A31 in dark (foreground/background). Critical clinical alerts use danger pair with explicit text and icon; never imply clinical severity by decorative color. Pending is neutral or warning according to workflow semantics; completed success; cancelled neutral; critical danger. Do not use red for ordinary negative financial numbers unless meaningful and accompanied by sign. Links underlined in prose. Sidebar navy in both themes, white labels, selected row #E7F0F7 with #073656 text; hover #164A6B with white. Disabled controls have explicit disabled semantics; no opacity applied to whole panels. Focus is a solid 2px outline, offset 2px, not a shadow; on navy use #FFFFFF or #93C5FD. Contrast gates: WCAG 2.2 AA text 4.5:1 (large text 3:1), meaningful nontext controls/indicators 3:1 against adjacent colors. Decorative dividers need not meet control contrast; never use divider as the only input boundary. Check every actual composited state including charts, focus, hover, selected and dark theme. No claims of conformance without rendered checks.

## 3. Typography
Inter, locally bundled WOFF2; fallback system-ui, Arial, sans-serif. No network font dependency. Base 16/24, weight 400; page title 28/36 600 (mobile 24/32); section title 20/28 600; card title 16/24 600; subheading 14/20 600; body 16/24 400; table and input 14/20 or 16/24 for clinical reading; label 14/20 500; helper 13/20; metadata 12/18 (never essential clinical data); KPI 28/36 600; dense KPI 24/32. Numeric data tabular-nums; no all-caps paragraphs; no letter spacing except short labels up to .02em. No text scaling via transforms. Respect browser zoom and user font settings. Critical values, units, medication doses, allergies, patient identifiers and warnings must not truncate. No fixed text containers that fail at 200% text size.

## 4. Spacing, borders and geometry
Spacing scale: 0,4,8,12,16,24,32,40,48,64. Use 4 for icon-to-small-label, 8 for icon-to-label and inline controls, 12 for compact grouped controls, 16 for card internals and mobile gutters, 24 for desktop content and section gaps, 32 for major section separation. Borders 1px; selected/focus outlines 2px; radius: controls 6, cards/panels 8, dialogs 8, tags 4, avatars 50%; never giant pill buttons or rounded tables per cell. Default shadow none. Floating menu/dialog only: neutral shadow 0 4px 12px rgba(0,0,0,.12); no shadow on cards, buttons, focus or badges. Separate regions using whitespace and borders, not stacked shadows.

## 5. Universal shell and responsive layout
Desktop ≥1280: sidebar 248, optional collapsed 72, header min-height 64, content padding 24, grid gap 16 or 24. 1024–1279: sidebar rail 72 with labeled tooltips and accessible names; content padding 24. 768–1023: off-canvas sidebar, padding 16, header min-height 64. ≤767: off-canvas sidebar, padding 16, header min-height 56; drawer width min(320px,100vw - 32px); safe-area insets for bottom actions. Main width fluid, max 1600 for dashboard composition; full width for data-heavy tables/clinical workspaces; forms max 960, single column reading max 760. Sidebar row min-height 44, icon 20, label 14/20, inset 12, gap 8. Sidebar section gap 16. Header controls min 44; breadcrumbs wrap or collapse intermediate items; no spec codes visible. Sidebar scrolls vertically independently; main content has one primary scroll region. Sticky headers/actions must reserve space and not cover focused controls, table rows or alerts. No fixed viewport heights on clinical content; use min-height:100dvh for shell with fallback. No horizontal page scroll at 320px. Local scrolling allowed for genuinely two-dimensional tables, imaging and timelines; provide accessible scroll labels. Layout based on available container width, not viewport alone. Use min-width:0 on flexible children, minmax(0,1fr) on grid tracks, flex-wrap for actions, box-sizing:border-box globally. Do not hide overflow to conceal layout bugs.

## 6. Exact component dimensions
All heights below are minimums unless explicitly fixed for icon or avatar. Widths are responsive target/minimums, not forced widths on narrow screens. No card fixed-height cropping. Cards in the same row align at top and may stretch to equal height only if all content fits. Never stretch text/icons/images to fill space.

| Component | Width rule | Min height | Padding | Gap |
|---|---|---:|---|---:|
| KPI card | target min 220; 1fr | 112 | 16 | 8 |
| Compact KPI | target min 180 | 88 | 12 | 8 |
| Quick action card | target min 180 | 88 | 16 | 12 |
| General content card | target min 280 | 120 | 16 desktop/mobile | 12 |
| Clinical summary card | target min 280 | 144 | 16 | 12 |
| Patient identity panel | full width | 88 | 16 | 12 |
| Patient queue item | full width | 72 | 12 | 12 |
| Alert panel | full width | 56 | 12 | 8 |
| Chart card | target min 320 | 320 | 16 | 12 |
| Empty state | full width | 160 | 24 | 12 |
| Standard button | content width | 44 | 0 16 | 8 |
| Small button (dense desktop only) | content width | 36 | 0 12 | 8 |
| Bedside/touch button | content width | 48 | 0 16 | 8 |
| Icon-only action | 44 (48 bedside) | 44/48 | 0 | 0 |
| Text input/select/date | full available | 44 | 10 12 | 8 |
| Bedside input | full available | 48 | 12 | 8 |
| Textarea | full available | 112 | 12 | 8 |
| Checkbox/radio | 20 visual; 44 target | 44 target | 0 | 8 |
| Status badge | intrinsic, wrap allowed | 24 | 4 8 | 4 |
| Tabs | intrinsic | 44 | 0 12 | 8 |
| Table header | column-dependent | 44 | 12 | 8 |
| Table row | column-dependent | 48; 56 clinical | 12 | 8 |
| Dense desktop table row | column-dependent | 40 | 8 12 | 8 |
| Menu item | full width | 44 | 8 12 | 8 |
| Toast | min(360px, available) | 56 | 12 | 8 |
| Modal | 480 small/640 standard/960 complex max | content | 24 desktop/16 mobile | 16 |
| Detail drawer | 480 standard/640 complex max | viewport | 24 desktop/16 mobile | 16 |

Cards: header flex-wrap; title and actions separated by 12; body grows; footer separated by 16 and optional divider. No nested card inside card unless genuinely separate content; use section divider instead. KPI label above value, context below; never duplicate same KPI. Quick actions precede statistics where applicable. Card grids: use repeat(auto-fit,minmax(min(100%,220px),1fr)) for KPI; max four columns, three at typical 1024–1279 content widths, two at tablet when space permits; one on narrow phones. General cards min 280; clinical detail two columns only when both fit, otherwise stack; no masonry for clinical reading order. Chart plotting area min-height 220, responsive legend, no clipped ticks. Cards remain visually stable on loading; skeleton uses same geometry, neutral static fill (no shimmer).

## 7. Iconography and imagery
Lucide only for interface icons; stroke-width 1.75 or 2 consistently (default 2), round caps/joins, currentColor. 16 for compact metadata and badge, 18 for compact table actions, 20 default navigation/buttons/inputs, 24 for key actions and card illustrations, 32 for empty states, 40 maximum for exceptional empty-state illustrations. Icon boxes fixed square, flex-shrink:0; no aspect distortion. Icon-only buttons require accessible names and tooltip on hover/focus; essential clinical actions have visible text. Avatars 32 compact, 40 standard, 48 patient identity, 64 profile; object-fit:cover; no stretched faces. Logos preserve natural ratio, max-height 32 header, 40 login; use approved brand assets. Medical images preserve aspect ratio with object-fit:contain; no diagnostic cropping or filters; specialist viewer controls remain independent. No emoji icons, filled decorative circles, mixed icon libraries, excessive icons, or redundant symbols.

## 8. Forms, tables, dialogs and clinical workspaces
Forms: label above input, 8 gap; field group 16; section 24; two columns only if each ≥280; mobile one column. Input text 16 mobile, avoid browser zoom; required markers explained; helper/error wraps; error border and text, not color alone. Never remove field label on focus. Long select options wrap in popup; selected value may use accessible disclosure if nonclinical. Buttons wrap into multiple rows without overlap; primary action first in visual hierarchy, destructive separated; one primary per logical action group. Loading retains label/width and prevents double submission. Table: actual semantic table, sticky header only within scroll region; cell vertical alignment top for multiline, middle for single line; text left, numbers right, units adjacent, actions right; row hover neutral, selection paired token + checkbox. Default columns allow wrapping; essential clinical values never ellipsized. Nonessential long text may truncate with keyboard/touch-accessible full disclosure. At narrow widths use prioritized columns with explicit details access or responsive stacked rows; never silently drop clinical data. Pagination and filters wrap; search min 200 when space allows, full width otherwise. Empty/error/loading/no-permission states distinct. Modal max-height calc(100dvh - 32px), scroll body, header/footer remain accessible; mobile complex forms full-screen. Focus trap, Escape where safe, return focus. No nested modals except approved blocking safety confirmation. Toasts max 3 visible, others queued; no critical alert only in toast; do not obscure active controls. Patient identity/allergy context visible where clinical workflow requires; identifiers and warnings wrap, no hidden critical information. Doctor/nurse/lab/pharmacy/radiology/triage workspaces use same tokens; queue-detail split only when queue ≥280 and detail ≥560, otherwise stack or navigate to detail with return context. Administrative and accounting screens same system, not separate color schemes. Print A4: white background, dark text, hide shell/action controls; preserve warnings, identifiers, page-break rules and readable tables.

## 9. Collision, distortion and density prevention
Never use absolute positioning for normal layout, negative margins, arbitrary z-index, scale transforms for fitting, line-clamp on clinical data, nowrap on whole panels, viewport-width children inside padded containers, fixed card heights, tiny fonts to force fit, or overflow:hidden as a repair. Absolute positioning permitted only for anchored overlays and intentional decorative-free indicators. Layer tokens: base 0, sticky 10, dropdown 30, drawer backdrop 40, drawer 50, modal backdrop 60, modal 70, toast 80, tooltip 90; portal within active modal when needed. Popovers flip/shift within viewport and scroll internally. No more than two density modes: standard and compact desktop tables; bedside always comfortable. Preserve 44 target default and 48 bedside; compact controls only desktop non-touch, minimum target 24 under WCAG exceptions not relied on for clinical actions. Reduced motion: disable nonessential animation; default transitions 120–160ms opacity/color only; no bouncing, pulsing or animated glow. Do not use color alone to express state; no adjacent saturated competing actions. Limit visible accent to primary action and meaningful status. Never suppress system high-contrast or forced-colors modes.

## 10. Implementation contract
Centralize tokens in shared CSS variables and typed theme mapping; expose shared Button, IconButton, Card, KPI, Input, Select, Badge, Table, Dialog, Drawer, Tabs, Alert, EmptyState, Skeleton and Shell primitives. Existing component framework may remain; remove conflicting default styles. Use container queries or intrinsic grid with fallback. Reference CSS:

```css
*, *::before, *::after { box-sizing: border-box; }
.app-main, .card, .flex-child { min-inline-size: 0; }
.card { background: var(--surface); color: var(--text); border: 1px solid var(--divider); border-radius: 8px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.kpi-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr)); gap:16px; }
.actions { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.button { min-block-size:44px; max-inline-size:100%; display:inline-flex; align-items:center; justify-content:center; gap:8px; padding:8px 16px; border-radius:6px; white-space:normal; }
.button svg { width:20px; height:20px; flex:none; }
:focus-visible { outline:2px solid var(--focus); outline-offset:2px; }
.text-wrap { overflow-wrap:anywhere; }
.table-scroll { max-inline-size:100%; overflow-x:auto; }
img, video { max-inline-size:100%; block-size:auto; }
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration:0.01ms !important; transition-duration:0.01ms !important; } }
```
This is a reference, not a replacement for semantic components or contrast verification. Do not apply generic image CSS to specialist viewer canvases. Lint feature code for raw hex colors, gradients, glow/filter effects, arbitrary spacing, unsupported icon sizes, hard-coded fixed heights and unsafe overflow rules; allow documented semantic exceptions only. Replace conflicting styles at source, not via accumulating !important patches. Do not modify API, RBAC, workflow or database to solve styling.

## 11. Release acceptance gates — mandatory for every screen
1. Inventory every route and role, including settings, nested detail pages, dialogs and print previews. Record route, role, theme, language, viewport, state, screenshot and pass/fail.
2. Test 1920×1080, 1440×900, 1280×800, 1024×768, 768×1024, 390×844, 360×800, 320×568. Include portrait/landscape, 200% text/zoom, 400% zoom reflow equivalent to 320 CSS px, keyboard and touch. Verify both languages; long French labels, long names, long codes, large numeric values, multiline addresses, long allergy/medication text, missing values and 0/1/100+ rows.
3. Zero unintended page horizontal overflow (scrollWidth ≤ clientWidth + 1px); zero clipped essential labels, hidden focus, overlapping unrelated controls, distorted icons/images, offscreen dialog buttons or blocked scrolling. Programmatic bounding-box checks plus human visual review; intentional overlays and table scrollers excluded with documented reason.
4. Verify computed token values, icon dimensions, card padding and min heights, button targets, font sizes, grid gaps, focus indicators, all semantic pairs and state contrast. Automated axe checks with zero unresolved serious/critical violations plus manual WCAG 2.2 AA review; automation alone is insufficient.
5. Capture normal, hover, focused, active, selected, disabled, loading, empty, error, critical, long-content, permission-limited and offline states. No decorative glow/gradient/shimmer in any state. Test sticky elements against scrolling and focused content.
6. Use visual regression baselines approved by reviewer; investigate each unexpected diff. Do not auto-accept baselines to pass tests. Run actual browser checks on Chromium, Firefox and WebKit; test supported mobile runtime separately if applicable.
7. Report per-screen evidence, unresolved exceptions with owner and deadline, and before/after screenshots. Fix all visual blockers before declaring styling complete. Clinical safety and broader production readiness remain separate gates.

## 12. Developer execution order
Inventory existing tokens/components; map conflicting styles; implement shared tokens and primitives; correct shell and responsive geometry; migrate all screens without changing workflows; run automated checks; review every role and edge state; fix failures; repeat until acceptance gates pass. Do not build another parallel design system. Do not claim 100% completion from specification alone.

## 13. Provenance and limitations
Preserved previously documented Warm Clinical palette anchors, Inter, shell geometry, 8px panels, 20px default icons, 44/48px controls, and no-glow/no-gradient direction from MEDICURIA v2.2. This version adds normative component dimensions, dark theme proposal, overflow rules, token pairs and acceptance gates. Exact v2.4 styling source and live repository were not inspected for this revision; additional values are explicit engineering defaults, not asserted to be extracted from that source. Rendered contrast, actual implementation and visual regression results remain unverified. This is a styling-only specification.
