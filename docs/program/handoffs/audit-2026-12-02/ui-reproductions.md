# Controlled browser reproductions

Audit of candidate `23c104dc325f992bc8723405c0994e284b18d279`, 2 December 2026. Windows, Node 26.13.0 and Chrome 158.0.8127.88. The fixture comparisons use disposable copies. The typography check uses an ordinary synthetic procurement account in the installed HTTPS demo. No tracked application or test file was changed.

## Three regression fixtures stop while loading CSS

**P2 · test infrastructure.** Each fixture injects `apps/web/app/globals.css` into a page on its synthetic origin. Line 1 imports `../../../packages/ux-core/src/action-colors.css`. Chrome requests `/packages/ux-core/src/action-colors.css`. Each fixture's existing route handler returns a 404 JSON response for that path. Playwright rejects `addStyleTag` before the React workflow assertions start.

| Existing fixture | Ordinarily served fixture | Same fixture serving the imported palette |
| --- | --- | --- |
| `tests/m04_clinical_entry.browser.mjs:59` | CSS requested, `page.addStyleTag: Event`, exit 1 | Exit 0, 21 assertion groups, zero clinical writes |
| `tests/m13_pharmacy_workspace.browser.mjs:38` | CSS requested, same error, exit 1 | Exit 0, 13 assertions, one simulated POST to the in-memory fixture |
| `tests/m13_queue_context.browser.mjs:40` | CSS requested, same error, exit 1 | Exit 0, 19 assertion groups, zero clinical writes |

For comparison, both runs used copies resolving React, Next, TypeScript and component source from the same checkout, with identical instrumentation logging the imported path. The sole behavioral difference between control runs was an exact match on the palette request. In the treatment the matching route returned `status: 200`, `contentType: "text/css"` and the contents of the tracked `packages/ux-core/src/action-colors.css`. Other routes and all test assertions were left intact. M04 reported component SHA-256 `f94b0cf592c0e849246a1ccda13aee3f954987b0b3cc84bf6b40070d1240b84f`. Both M13 runs reported `47dde45d74fdb04c5777df8bd5322477e350ebb72e06d8261306d9597508a98b`.

**Regression gate.** Have each fixture load the real shared stylesheet through its existing fixture boundary or the same asset bundling as the app. Run the three tracked tests unchanged against the repaired fixtures and retain the response status/content type for required stylesheets. The passing treatment is evidence from a diagnostic control. The tracked harnesses still fail at the audited commit.

## The 19px item is the records section heading

**P2 · shared operations typography and measurement.** Using the procurement account picker, opened `/workforce/clinical/M21-S01` over trusted HTTPS. The document returned 200. A fresh browser context was used per language. The read-only route guard admitted the normal sign-in and rejected domain mutations. After confirming the actual document language, we measured the computed font size in both viewport sizes.

| Language | Widths measured | DOM and observed size | Existing scan |
| --- | --- | --- | --- |
| English | 320px and 1440px | `.opsPanel h3` contains the direct text **Records**. The heading computes to **19px** at both sizes. | Reports no items below 20px |
| French | 320px and 1440px | `.opsPanel h3 > span[lang="fr"]` contains **Dossiers**. The heading and its span both compute to **19px**. The span measured 74 × 26px with 29.45px line height at both sizes. | Reports one `span:19` |

This text labels the list from which the operator selects a record. `apps/web/components/OperationsWorkbench.tsx:624` renders the region and heading. `apps/web/components/OpsLang.tsx:41` returns a bare text node for English and a language-tagged span for French. `apps/web/app/workforce/operations/operations.module.css:49` sets `.opsPanel h3{font-size:19px}`. The audit enumerates a fixed list of tags, omits headings, and requires direct text nodes. French is counted through the span. English is missed because the heading is its only element. See `tests/e2e_installed_desktop_audit.cjs:185`.

**Regression gate.** Align the heading style with the project's 20px check and include visible headings in typography measurement without double-counting a translated wrapper. Verify English and French at 320px and 1440px with the shared operations panel. The source rule is shared. Direct observation here was on M21-S01.
