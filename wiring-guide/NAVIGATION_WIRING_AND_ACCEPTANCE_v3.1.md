# MEDICURIA — Navigation Wiring & Functional Acceptance v3.1

**Status:** P03/shared integration contract and audit findings; NOT proof of functional navigation or clinical approval.  
**Parent:** `MEDICURIA_WIRING_AND_FUNCTIONAL_ACCEPTANCE_STANDARD_v3.0.md`.\
**Source inspected:** `apps/web/lib/app-shell/catalog.json`, `apps/web/components/app-shell/AppShell.tsx`, `ModuleHome.tsx`, M18 patient portal, M19 billing, `registers/canonical-screens.json`, `registers/screen-routes.json`, `tests/app_shell_web.test.mjs`, `tests/test_navigation_contract.py`, architecture v2.1, UIUX v1.1. Always re-inspect current `main` before modifying code.

## 1. Definition

A MEDICURIA screen is **navigation-wired** only if an authorized persona can reach the intended distinct task from the correct shell, preserve the correct patient/encounter/facility context, perform or initiate the intended permitted action, traverse forward/back/refresh/deep-link/browser history, and receive honest denied/offline/expired states. Its active item, breadcrumbs, focus and history must describe the **same task**. An HTTP 200 or menu link counts as route inventory, not navigation acceptance.

**Three shells:** workforce, patient/proxy and platform operations. **Seven workforce catalog groups, 40 modules, 12 shared screens and 249 module screens = 261 canonical screen IDs**. Never create duplicate screen IDs or move patient data into public URLs. The full route is defined by `apps/web/lib/app-shell/catalog.json` at inspected source; do not force every screen onto `/workforce/clinical/<ID>`.

## 2. Current source-derived navigation gaps (not independently reproduced in a live browser)

| Finding | Evidence | Required behavior / owner |
|---|---|---|
| Shared-path M19 billing screens | Seven catalog entries use `/workforce/revenue/billing#S01` through `#S07`; `AppShell` identifies `aria-current` and breadcrumbs using pathname stripped of hash | P03 shell integrator coordinates with **Newest Claude M19**. One and only one tab, sidebar item and breadcrumb may be active; direct hash deep-link, hash change, Back/Forward and a click from the already-mounted page must show the requested billing task |
| Shared-path M18 patient portal screens | Eight M18 entries use `/portal/patient`; `PatientPortal` currently tracks selected task in local `useState`, and its server page passes no screen selector | **Newest Claude M18** owns a URL-backed, validated, patient-session-scoped task selector/deep-link and history behavior. P03 reviews shell/contract. Use safe stable task ID, not patient names/clinical facts |
| Canonical route register drift | `registers/screen-routes.json`, `tests/test_navigation_contract.py` and `tests/canonical_261_route_registry.test.mjs` retain a historical `/workforce/clinical/<ID>` assumption; actual app-shell catalog deliberately uses portal, billing and specialty paths | P03 reconciles the *authoritative runtime route registry* with canonical IDs and regression coverage, preserving historical artifacts and IDs. Never silently rewrite a historical evidence file to fake tests |
| Capability visibility | `AppShell` renders every group/module link with a status label; BFF controls remain authoritative | P03 + M33 owner: document which statuses are visible versus actionable; prevent unauthorized task listings, preserve safe explanatory denial for deep links and never equate hidden menu with access control |
| Portal shell | `/portal/patient` is independently gated by `PatientPortalGate`; no `apps/web/app/portal/layout.tsx` was found at inspected source | **Newest Claude M18** with P03: audit patient/proxy navigation, acting-for banner, scoped proxy grant/expiry, session expiry, back/refresh and secure return without reusing workforce privileges |
| Historical route tests | Existing tests prove route registration/source presence, not fully navigable tasks | P03: add real browser navigation journey tests rather than counting 261 responses as 261 working screens |

The above are **source findings and actionable test hypotheses**, not claims that every user journey currently fails.

## 3. Navigation hierarchy — one application, not 40 disconnected sites

1. **Authenticated landing:** valid identity → permitted facility/cell → role/shift (where applicable) → role-task home; task-focused quick actions above decorative statistics.
2. **Primary navigation:** shell → catalog group → owned module → named task screen. Keep labels EN/FR, grouped logically and searchable when large. Desktop sidebar, tablet collapse and accessible mobile drawer must use the *same route contract*.
3. **Task navigation:** worklist → authorized record → action/review → confirmation → next task. Back returns to the right worklist with safe filter/scroll; unsaved drafts trigger permitted leave/keep/discard choices.
4. **Clinical context:** patient + encounter context must remain consistent across M01→M02/M03→M04→M05/M06→M07/M08/M09 and clinical consumers. On patient switch, clear prior query caches, invalidate stale draft scope and re-authorize the next screen. No cross-patient data flash.
5. **Cross-module links:** carry opaque non-sensitive IDs *only where policy permits*, or use bounded server-side scoped context; re-check authorization in the destination service. Signed/leased navigation context must expire and be validated. Never pass bearer credentials, patient names, diagnoses or clinical text in URL/query/analytics.
6. **Navigation exception states:** no session, forbidden role, revoked proxy, wrong cell, retired route, unknown task, service unavailable/offline and stale state must lead to safe and useful locations without disclosing patient existence.
7. **Other surfaces:** reports, document viewer/verification, print view, history, native staff, patient portal and platform cell-operator dashboards need a return path and distinct task identity. No dead buttons, fake routes or endless redirects.

## 4. One authoritative runtime route resolution contract

For each screen ID maintain a traceable record:

```json
{
  "screenId": "M19-S02",
  "shell": "workforce",
  "module": "M19",
  "declaredHref": "/workforce/revenue/billing#S02",
  "basePath": "/workforce/revenue/billing",
  "taskSelector": {"kind": "hash", "value": "S02"},
  "displayNameKeys": {"en": "FROM_CATALOG", "fr": "FROM_CATALOG"},
  "requiredCapabilities": ["DERIVE_FROM_AUTHORITY_AND_SERVICE"],
  "contextPolicy": "NO_PHI_IN_URL",
  "routeSource": "apps/web/app/workforce/revenue/billing/page.tsx",
  "taskRendererSource": "apps/web/components/billing-and-cashier/BillingWorkbench.tsx",
  "deepLinkTest": "NOT_WRITTEN",
  "backForwardTest": "NOT_WRITTEN",
  "roleDenialTest": "NOT_WRITTEN",
  "status": "NOT_VERIFIED"
}
```

This is an **illustrative evidence row**, not a verified permission grant or completed test. Where a path is shared by multiple screen IDs, there MUST be a persistent **authorized task selector** (fragment, validated query parameter, named nested route, or equivalent documented state) that survives direct navigation, refresh and history. A common URL without a persistent selector is insufficient evidence of distinct navigable tasks.

Do not change public URL contracts without an ADR, redirect/compatibility plan, valid deep-link tests and both module owner + P03 review. Preserve screen IDs. Source-of-truth precedence: current verified runtime catalog + current source + architecture/UIUX, then reconcile legacy `screen-routes.json` under an explicit historical/operational distinction.

## 5. Required browser navigation matrix

For **each of 261 screen IDs**, attach exact-head browser evidence for:
- Click from correct shell and group; assert exactly the intended task (visible heading/task marker), NOT only URL/200.
- Direct deep-link, refresh, duplicate browser tab, Back/Forward and re-entry after role/facility changes.
- Exactly one active breadcrumb/sidebar/task indicator; correct EN/FR label and locale switch preservation.
- Keyboard-only navigation, focus/skip-link/drawer toggle, Escape, return focus, accessible name and visible focus.
- Responsive behavior at narrow mobile, tablet and desktop; no overlapping menus, truncated critical actions or unintended horizontal page scrolling.
- Unauthorized, unlicensed, expired, revoked, wrong-cell and wrong-patient cases; safe denial with no existence leaks.
- Unsaved form, pending mutation, unknown outcome, offline/stale and conflict transitions with context-preserving safe navigation.
- Link to next authorized cross-module workflow, with record reference and distinct role/consent re-check.
- Patient/proxy portal separately: acting-for grant and expiry, logout, session replacement and no staff shell privilege leakage.
- Billing/task selector specifically: clicking `#S01` then `#S02`, refresh, deep-link and history must show the correct panel and exactly one active link.

**Navigation acceptance = actual real-browser PASS** for all applicable cases at an immutable PR head, plus module-authorized target functionality. An E2E report with FAIL, BLOCKED, skipped tests or missing coverage is not a pass.

## 6. Implementation order and ownership

**P03 shared integrator:** reconcile catalog vs historical route ledger; define route/task-selector contract; navigation acceptance test harness; shared shell breadcrumb/aria-current context; guard shared-file leases; exact-head CI and PR review. Do not code M18/M19 domain logic.

**Original Claude / Newest Claude module owners:** implement their own module's task selector, sidebar destination behavior, cross-module contextual actions, correct server-side denial, safe Back/Forward, and browser tests. M18/M19 page behavior belongs exclusively to **Newest Claude**.

**Execution order:** (1) verify G-S01–G-S12, session/role/facility and shell context; (2) fix path-selector navigation contracts on shared-path modules; (3) prove M01 task journey; (4) for every module add task navigation tests in the same module PR as functionality; (5) prove W01–W14 cross-module navigation plus state integration. Parallel disjoint owner work is allowed; edit shared shell/catalog/route registers under one exclusive lease only.

## 7. Navigation acceptance record / gating

```text
CURRENT MAIN SHA: ...
SCREEN ID / MODULE OWNER / SHELL: ...
CATALOG HREF / RESOLVED TASK SELECTOR / PAGE SOURCE: ...
EXPECTED vs ACTUAL TASK AFTER CLICK / DIRECT-LINK / RELOAD / HISTORY: ...
BREADCRUMB / EXACTLY ONE ACTIVE ITEM / ROLE-SCOPED MENU: ...
PATIENT / FACILITY / ENCOUNTER CONTEXT (SYNTHETIC ONLY): ...
SESSION EXPIRED / ACCESS DENIED / CROSS-CELL NEGATIVE: ...
EN/FR / RESPONSIVE / KEYBOARD / SCREEN READER: ...
LINK TO NEXT TASK / CROSS-MODULE CONSUMER: ...
BROWSER TEST COMMAND / ARTIFACT URL / EXACT HEAD SHA: ...
ISSUE WITH FIRST FAILING LAYER AND MODULE OWNER: ...
STATUS: NOT_VERIFIED | BROKEN | BLOCKED | VERIFIED
```

**No formal certification or clinical release is implied by a navigation pass.** Full module functional wiring and source-to-evidence validation remain required under the parent v3.0 standard.
