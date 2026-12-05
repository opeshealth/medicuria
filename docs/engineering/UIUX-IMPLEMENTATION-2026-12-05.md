# UI/UX presentation implementation — 5 December 2026

PR [#532](https://github.com/opeshealth/medicuria/pull/532) continues from main `5d7dc91d20ecb66feb93726061f58a49e43e65b2`, which already contains the four merged PRs #528–#531. Application source: `fb5f489918e84aaa16fc19b21a9ce5fc0aa40d1d`; tree `fe662960ada5e42d68f7d58e3d157332fac64e37`. [Machine-readable evidence](verification/UIUX-PRESENTATION-2026-12-05/report.json).

The implemented scope is the presentation of existing workspaces and shared controls. This is not certification of the whole UI/UX specification or delivery of the uncommissioned specialty workflows. The approved light theme remains the clinical default.

## Changes

| Specification requirement | Implemented behavior |
|---|---|
| Local Inter, recorded license, no external font dependency | Unmodified normal and italic Inter 4.1 variable fonts are bundled with the SIL OFL license, pinned upstream commit and SHA-256 manifest. Web and deployment-manager builds package the same files. Compiled-browser tests verify local font responses and successful font loading. |
| Shared semantic palette and readable type | 43 stylesheets now use the prescribed scale, semantic colors, separated focus/error cues and standard panel/control shapes. Remaining module palettes in privacy, audit, access, mortuary, operations and clinical readers were replaced. Undersized guidance and patient references were corrected. Existing approved sign-in branding and dedicated print layouts are retained. |
| Explicit card actions | Dashboard figures and labels remain selectable text. A visible, named, focusable action follows them; the whole card no longer intercepts clicks. |
| Clinical tables and mobile records | Doctor, nursing and diagnostics worklists use 16px clinical values. Explicit table/row/header/cell semantics survive their CSS card presentation. |
| Readable forms and consistent action order | Two-column field groups collapse according to their container rather than the viewport, retain a two-column ceiling on wide panels, and the shared form section is bounded to 960px. Primary action order matches the DOM, keyboard and visible layout. Eight existing billing submit bars and the billing field wrapper now use the shared components, preserving their handlers, field IDs, required state and descriptions. |
| Dialog focus, safe initial action and reflow | Existing billing, patient-attribute, template, HR, nursing, privacy and audit dialogs keep Tab within visible enabled controls. Billing dialogs have unique names/descriptions. Safe cancel/keep-editing focus is explicit where the safe action was not first. Dialogs scroll internally, fit short/mobile viewports and restore focus through native modality. Catalogue dialogs use the same keyboard handling. |
| Consistent catalogue and document-library presentation | Catalogue headings, navigation targets, field grids, colors, shapes and mobile document-library spacing follow the shared scale. Prototype restrictions, sample marks and issuance gates remain. |

The change extends existing code. It does not add duplicate workstations, clinical definitions, API permissions, database changes or package activation. It does not dispatch or enable GitHub workflows.

## Executed checks

| Check | Result |
|---|---|
| Exact application source production build | PASS, 1,376 generated pages; TypeScript PASS |
| Integrated Node regression manifest | 487 passed, zero failures/skips |
| Targeted billing, privacy, audit, mortuary and deployment contracts | 61 passed, zero failures/skips |
| Standalone browser programs | 42 passed on the final application source, zero failures; initial measurement-race diagnostic retained |
| New shared component browser | 144 assertions across nine widths, including real font loading, explicit card actions, keyboard order, clinical tables, independent invalid/focus states, safe dialog focus, containment, Escape and focus return |
| Compiled public application | 36 visits and 432 assertions across EN/FR requests and three widths, including all 12 dialog specimens; public catalog content is not claimed fully localized |
| Catalogue and specialized prototypes | All 261 routes; 252 specialized screens at two widths, 504 viewport checks; zero failures and zero clinical network calls |
| Document catalogue | Three viewport/filter checks; zero failures |
| Compiled anonymous workforce navigation | 522 bilingual visits, 261 coded redirects, 59 aliases and 42 home redirects; zero failures |
| Blank sample printing | 59 PDFs / 204 physical pages; zero missing marks or language-check failures |
| Deployment manager | Build PASS and 23 controlled browser checks PASS, including packaged font loading |
| Security recheck | Final application source `fb5f489`: all four CodeQL language analyses PASS, no new alerts. The exact merged-head result is retained in PR #532 checks. |

The final production build, Node manifest and shared-component browser assertions exercise the source SHA above. The public/catalogue/print audits use identical affected sources: the final follow-up only enforces a two-column ceiling on form selectors absent from those specimens. All 42 standalone browser programs passed again after that fix. Exact changed-file hashes, initial diagnostic failures and final logs are retained.

Two test harness assumptions were corrected without dropping assertions: heading query/measurement now runs in one browser evaluation to avoid detached-node measurements; blank-print readiness follows the sample content and fonts, and each language comparison explicitly starts in English because the installed shell remembers the previously selected language. The print report records physical-page and language results separately from sample issuance authorization.

## Remaining delivery and acceptance

- Run the authenticated hospital installation matrix: 23 roles, EN/FR homes, real task clicks and owner-service responses. This environment still cannot reach the retained hospital installation. Anonymous checks and synthetic fixtures do not replace that matrix.
- Complete native 200% window zoom, real device and assistive-technology acceptance. The available headless browser cannot execute the existing native-window zoom test; no emulation is recorded as a pass.
- Finish the new specialty workflows using approved field schemas and commissioned owner API bindings. The existing typed renderer, safety checks and inactive registry do not constitute 20 connected specialty workspaces. The twelve proposed clinics remain inactive. Their exact prior gaps remain in [the specialty integration handoff](STYLING-SPECIALTY-INTEGRATION-2026-12-05.md).
- Independent clinical, privacy, terminology and production authorization remain open. Acceptance flags and live dark-theme gates are unchanged.

Continue from this merged source and its evidence. Do not rebuild the same screens or overwrite the preserved clinical ownership and review boundaries.
