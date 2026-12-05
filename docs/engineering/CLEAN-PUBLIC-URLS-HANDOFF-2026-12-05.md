# Clean public URLs and page names

Owner request: remove specification codes such as `/M02`, `M02-S01` and `S00` from public page addresses and visible navigation. This follow-up extends the existing named workforce routes to the remaining catalogues and document pages. It uses the existing renderers; it does not create replacement screens or clinical services.

Base: `87ba06477e529609ce15d5987c383e65db76f537`, preserving Claude's latest shell, dashboard, patient portal and specialty updates. Branch: `work/chatgpt-clean-public-page-routes-2026-12-05`. The commit containing this report and its pull request identify the immutable publication; consult the PR for the final security checks and merge result.

## What changed

| Old address | Public address |
| --- | --- |
| `/M02` or `/workforce/M02` | `/workforce/scheduler` |
| `/M02-S01` or `/workforce/clinical/M02-S01` | `/workforce/appointments/appointment-calendar` |
| `/ui/catalog/M02-S01` | `/ui/catalog/appointments/appointment-calendar` |

All 261 catalogue previews, 376 structured printables, 304 document templates, six patient portal document templates and six record-linked print previews now have named addresses. Existing registered bookmarks redirect with HTTP 307 for GET/HEAD. Language and record-reference parameters survive; obsolete module/screen selectors are removed. Unknown identifiers remain unavailable. Writes are not redirected.

Menus, breadcrumbs, module filters, related-page links, document toolbars, browser titles, workflow references and preview state selectors now show words. The nine identity previews also use named headings and accessible section labels. Internal IDs still identify permission scopes, API operations, source registers and print provenance; clinical codes and patient/record identifiers are not rewritten.

The generated map is `apps/web/lib/app-shell/public-page-routes.json`. Regenerate it with `python tools/generate_public_page_routes.py` when authoritative templates or registered screen routes change. Use `catalogPath`, `printablePath`, `documentPath`, `portalDocumentPath` and `boundPrintablePath` from `public-page-routes.mjs` for links. Use existing `screenPath` and `homePath` for operational tasks and role homes. Named rewrites invoke the original handlers and preserve their authorization and issuance controls.

## Executed verification

Evidence is in [verification/CLEAN-PUBLIC-URLS-2026-12-05](verification/CLEAN-PUBLIC-URLS-2026-12-05/report.json). The report records the production build ID, base commit, source hashes and limitations.

| Check | Result |
| --- | --- |
| Production Next.js build, TypeScript and static generation | Passed; 1,376 pages |
| Integrated Node regression manifest | 509 passed; zero failed or skipped |
| Named preview/document pages | 953 returned successfully |
| Preview/document legacy redirects | 953 passed |
| Bare module/screen redirects, root and workforce forms | 602 passed |
| Rendered preview labels | All 261 checked; no specification-code matches or browser exceptions |
| Named-page responsive/history/request guards | 15 viewport checks, four history checks, 15 HEAD/POST/unknown-route checks passed |
| Existing workforce compatibility and bilingual anonymous navigation | 261 legacy screen redirects, 59 aliases, 42 homes, 522 EN/FR screen visits passed |
| Compiled public UI and dialog specimens | 36 visits, 432 assertions passed |
| Catalogue regression | 261 routes and 21 viewport checks passed |
| Specialized prototype regression | 504 viewport checks across 252 prototypes; zero failures and zero API calls |
| Document catalogue layouts | Three passed |
| Printed document provenance | 59 documents, 204 physical pages; no missing marks |
| Acceptance-register and source-extraction validation | Passed; institutional acceptance remains pending |

The 504-prototype check ran before the final badge fix on the separate nine identity previews and the concurrent application portal/specialty update. Its 252-preview renderer, data and styles did not change afterward. The final compiled named-page run revisited all 261 previews. The final build, integrated regression, anonymous operational navigation and public UI checks include the latest concurrent changes.

Two older test expectations were updated to reflect the already-shipped role dashboards and the profile menu closing during navigation. Their scope/denial and modified-click assertions remain. The new browser test waits for client navigation and accepts valid relative HTTP Location headers. These test corrections do not relax application authorization.

## Installed application handoff

Pull the merged main containing this change, install its locked dependencies, rebuild and restart the actual deployment. Changing GitHub source alone does not update an already-running application. Confirm its build identity, then test a fresh sign-in, normal role/task links, old bookmarks, refresh and back/forward in EN/FR. `/M02` must end at `/workforce/scheduler`; the calendar must end at `/workforce/appointments/appointment-calendar`.

Run the named-page browser test with `MEDICURIA_UI_BASE_URL` pointing to the built application and the full authenticated `tests/human_readable_workforce_routes.browser.mjs` matrix with the required installed environment. The anonymous option explicitly does not test signed-in clinical workflows. Keep the remaining native zoom, device/accessibility, specialty owner-contract and clinical commissioning requirements from `CLAUDE_CONTINUE.md` open.

Deployment is unconfirmed from this environment. This report verifies the routing/presentation change and preserves existing release boundaries; it does not certify complete specialty delivery or hospital readiness.
