# MEDICURIA — Wiring & Functional Completion Standard v2.0

**Product decision:** Build every functional application and wire all 40 modules and 261 canonical screens **before formal platform certification**. Security-by-design, privacy, patient safety, data integrity, unit/integration/browser tests and safe failure behavior are required during development; clinical/institutional go-live authorization is separate.

**Repository:** `https://github.com/exerateanalytical/medicuria`\
**Evidence inspected:** canonical `main` at `4c51208c56b9cc0686b80bbc95e74424e8cc33ad`, 10 November 2026; `AGENTS.md`; ownership register; architecture v2.1; UI/UX v1.1; actual app shell, Compose, tests, service folders and acceptance scripts. **Re-fetch current `main` before execution; this inspected SHA is NOT a permanent integration base.**

**Document scope:** Executable engineering method and repository-known commands. File existence and commands read from source **are not claims that they have passed**. No containerized MEDICURIA runtime was launched during authoring. In particular, the root README contains historical checkpoint text and must not be treated as current integration evidence.

## 0. The rule that ends repeated rewiring

**One verified workflow at a time, inside one exclusively owned module; one controlled shared integration lane; no mass UI rewrites.**

A module is fully *engineering-wired* only when **all** its specified actions (not only primary buttons) are connected from authorized navigation through BFF/API to the relevant Java/domain service, transaction and database, then visibly re-read after persistence. Cross-module consumers, reports, printables, EN/FR and applicable native flows must actually work. Required test evidence must be tied to an exact commit SHA. No live patient data in engineering tests.

**Do not block parallel ownership lanes unnecessarily:** Original Claude and Newest Claude may implement different modules simultaneously on separate branches when file leases and interfaces are disjoint. But the **shared shell, BFF, routing, common contracts, migrations and a single dependency integration point must be serialized**. This is *not* a ban on parallel independent engineering. Do not claim that posting to GitHub automatically launches Claude workers.

### Roles and non-negotiable boundaries

| Role | Modules | Work |
|---|---|---|
| Original Claude | M01–M13 and M21–M27 | Own the full missing source and UI of exactly these 20 modules |
| Newest Claude | M14–M20 and M28–M40 | Own the other 20 modules |
| Integration lead / ChatGPT | No domain modules | P03/shared contracts, shared-file leases, CI, migration collision review, integration and green PR merges |
| Codex | None until new owner instruction | No domain implementation |

Maximum 10 real workers per Claude coordinator **only where actually supported**; each worker executes one module at a time, then its second module per `workerPools` in `registers/production-completion-ownership-40-v1.json`. Never assign a module or shared file to two writers simultaneously. No branch deletion, force-push, history replacement or loss of distinct historical functionality.

**Product-owner authorization, 10 November 2026:** All 40 modules, including the 14 formerly source-UNKNOWN modules, may be developed. The prior Issue #71 *pre-implementation* restriction is superseded by recorded owner comments. **This does not turn off runtime safety controls, approve dangerous clinical workflows, or certify a hospital release.** Existing checked-in `AGENTS.md`, ownership register, UI gates and CI may still contain old language/flags: reconcile via a separate reviewed P03 control-plane PR, without silently loosening permission checks, clinical safeguards or production release denial.

## 1. SOURCE OF TRUTH: avoid false uniform route assumptions

The 261 required screens are **12 shared** (`G-S01`–`G-S12`) **+ 249 module screens**. Exact definitions: `registers/canonical-screens.json`; required fields/workflows: `docs/authority/MEDICURIA_UIUX_Master_v1.1.md`; source-extracted items: `registers/acceptance/specifications/{<fileStem>,platform,dispatch}.json`; scored ledger: `registers/acceptance/modules/<fileStem>.json`.

**Actual navigation routes, which override any guessed URL pattern:** `apps/web/lib/app-shell/catalog.json`. Most clinical screens use `/workforce/clinical/<ID>` implemented by `apps/web/app/workforce/clinical/[screenId]/page.tsx`. But some modules use another deliberate route: **M18 patient portal** has screens routed to `/portal/patient`; **M19-S01** uses `/workforce/revenue/billing#S01`; other modules may differ. A fragment `#S01` is an in-page selection, not a Next route. Check route catalog and actual page source for EACH screen; do not duplicate URLs or assume all 261 are canonical clinical URLs.

**Critical:** `apps/web/app/workforce/clinical/[screenId]/page.tsx` still has an `UnintegratedScreen` fallback. A page returning HTTP 200 or appearing in the navigation catalog **does not prove functionality**. Inspect which render branch the screen actually takes, the underlying component, and the full action chain.

### Verified repository structural entrypoints (paths verified at inspected main)

| Layer | Existing path / artifact | Engineering use |
|---|---|---|
| Web app | `apps/web/package.json`, `apps/web/app/`, `apps/web/components/` | Next.js 16.4.5/React 19.3.1 source; inspect routes and handlers |
| Shell | `apps/web/lib/app-shell/catalog.json`, `apps/web/app/workforce/layout.tsx` | 261 entrypoint routes, EN/FR shell and role-based navigation |
| Typed frontend | `apps/web/app/workforce/clinical/[screenId]/page.tsx` | Maps canonical screen IDs to existing components or unintegrated state |
| BFF | `apps/web/app/api/` (registry, scheduling, clinical, operations, etc.) | Same-origin authenticated service proxies; check policy per route |
| Clinical service | `services/clinical-core/`, `pom.xml`, `db/` | Java service and PostgreSQL migrations; scoped patient/encounter actions |
| Operations service | `services/operations-core/`, `pom.xml`, `db/` | Shared operations modules, migration and RLS collision hot spot |
| Scheduling service | `services/scheduling-core/`, `pom.xml`, `db/` | M02 scheduling controller/service/contracts |
| Other domain services | `services/` | Clinical, operations, referrals, portal, privacy, audit, analytics, nutrition, HR and other existing services; map per module, not assumption |
| Synthetic infrastructure | `deploy/synthetic/compose.yaml` and `compose.e2e.yaml` | Disposable PostgreSQL 18.6, synthetic OIDC, TLS edge and service test cluster |
| E2E runner | `tests/e2e_synthetic_browser.cjs` | Browser + DB readback for **currently coded M01–M06, M21** test steps only |
| CI | `.github/workflows/` | Exact-head required source, browser, PG, security, UI and module acceptance checks |
| Acceptance | `docs/quality/MODULE_ACCEPTANCE_POLICY.md`; `tools/verify_module_acceptance.py` | Evidence accounting; not a runtime test |

**Pin compatibility to the inspected source rather than replacing the stack:** root `package.json` specifies npm 10.9.2; web Next 16.4.5, React 19.3.1; both mobile apps currently use Expo 54, React Native 0.81.4, not an assumed newer stack. The synthetic Compose image is PostgreSQL **18.6**. Java 25 is a required engineering target; verify each service's actual POM and build matrix, not from an architecture heading alone.

## 2. The two concrete traps that previously masqueraded as wiring failures

1. **The base Compose stack intentionally has staff login off.** `deploy/synthetic/compose.yaml` configures direct HTTP service origins and says staff identity bootstrap remains off, so staff sign-in fails closed. Do not diagnose a 503 there as a broken M01 screen. For browser integration, use the **TLS-enabled E2E overlay** and its proper synthetic issuer, token exchange and HTTPS origins.
2. **The E2E runner's process exit status can be misleading.** `tests/e2e_synthetic_browser.cjs` exits nonzero on `FAIL` but can exit **zero with `BLOCKED` steps**. Inspect the generated `summary.json` and fail your gate whenever **failed > 0 OR blocked > 0**; use the included helper command.

Also: module development authorization does not automatically enable module gates. `apps/web/lib/app-shell/module-status.mjs`, BFFs and Java gates can intentionally return `module_not_authorized`. Classify this as **config/development gate pending policy reconciliation**, not as a request to disable authentication, RLS, emergency checks, patient consent or production clinical release gates.

## 3. Boot a real synthetic end-to-end environment (only synthetic records)

### Preconditions

- Checkout latest `main` into a **disposable development workspace**; inspect open PRs and current file locks. Do **not** work directly on production or live hospital volumes.
- Docker + Docker Compose plugin available and running; enough RAM/disk to build Java/Next images; `bash`; Node/npm for local tests; Python 3; Chrome/Chromium and `playwright-core` for the external browser runner. Native mobile work additionally needs the relevant Expo toolchain and device/emulator.
- **Use synthetic, isolated test data only.** No real patient names, identifiers, photographs, credentials or exported production databases. Never commit credentials.

### Execute in repository root

```bash
# 0. Confirm the exact source, clean worktree, and pinned tooling.
git fetch origin main
git rev-parse origin/main
git status --short
node --version
npm --version
docker compose version

# 1. Static consistency and basic app build checks (read source scripts first).
python3 tools/check_duplicate_migration_versions.py
python3 tools/verify_spec_extraction.py
python3 tools/verify_acceptance_crosswalk.py
python3 tools/verify_module_acceptance.py
npm ci
npm run check
npm run build -w @medicuria/web

# 2. Synthetic FULL BROWSER STACK — do not use base-only Compose for staff login.
# WARNING: this resets the named synthetic Compose project's data volumes.
bash deploy/synthetic/e2e/up-e2e.sh

# 3. Inspect actual running health and logs.
docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml ps
docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml logs --tail 100 web clinical-core oidc-issuer
```

`up-e2e.sh` **executes `down -v --remove-orphans`** before booting; even `--nobuild` resets volumes. `deploy/synthetic/up.sh` likewise resets the `medicuria-synthetic` Compose project and does not activate web sign-in. **Never run either against valuable data or shared persistent test state; snapshot/export disposable fixtures before reset.** Boot success is not an accepted module.

The browser runner uses synthetic local domain names and TLS; default overlay edge binding is `127.0.0.1:13443`, OIDC issuer `127.0.0.1:13444`. It uses Chrome host resolver rules to map `web-synthetic.test` and `oidc-synthetic.test` to those ports; a normal browser URL may require local DNS/host setup. **Do not claim the site is browseable merely because Compose says healthy.**

### Run an actual M01 browser step

The source E2E script currently implements steps for `M01,M02,M03,M04,M05,M06,M21` only. Its module steps vary in coverage; **M01 E2E tests a real registration command and database readback, not all six identity screens**. More tests must be authored for correction, matching, review and merge.

```bash
# Use the installed path/location of Chrome or Chromium for your workstation.
# PLAYWRIGHT_CORE_PATH must resolve to an installed playwright-core package.
# Example after obtaining the CI-pinned playwright-core version locally:
export PLAYWRIGHT_CORE_PATH="$PWD/node_modules/playwright-core"
export CHROME_PATH="/usr/bin/google-chrome"  # replace with installed Chrome/Chromium path
node tests/e2e_synthetic_browser.cjs --lang both --steps M01

# This gate catches BLOCKED even if the Node test runner exits 0.
python3 "wiring guide/tools/medicuria_wiring_gate.py" e2e-summary \
  --file e2e-synthetic-results/summary.json --required M01
```

The source workflow `.github/workflows/synthetic-browser-e2e.yml` installs `playwright-core@1.48.2` for CI; do not silently upgrade the tooling in production source. The command above is a **source-derived instruction, not a test claimed executed in this document**. Review screenshots, exact request and response status, consent behavior and DB evidence from the E2E artifact.

**Optional backend tests** (match actual module and required CI matrix; some real PostgreSQL integration tests need test environment variables and will otherwise skip or block):

```bash
mvn -B -ntp -f services/clinical-core/pom.xml test
mvn -B -ntp -f services/scheduling-core/pom.xml test
node --test tests/app_shell_web.test.mjs
python3 tools/refresh_acceptance_status.py --check
```

Never treat a Java test that skipped PG classes as PG evidence. Use the repository's `tools/assert_surefire_ran.py` and required-class lists where the relevant CI workflow specifies them. Verify migrations, restricted user and FORCE RLS inside the disposable real PG environment, using the actual service configuration from CI/Compose.

## 4. The exact *first broken edge* diagnostic method

When a module "doesn't work", **do not regenerate the UI**. Reproduce a single action with synthetic data, capture a correlation ID/record ID, and use this order:

1. **Navigate:** Is the actual entry route from `catalog.json` correct? Did the page select a real component, or `UnintegratedScreen`?
2. **UI handler:** Did the expected DOM event submit? Is the form blocked by required validation, pending state, role, or unresolved token?
3. **Network/BFF:** In browser DevTools, identify **the exact URL, method, status, JSON error code, request correlation and time**. Is there a request at all?
4. **Identity:** For 401/403, verify synthetic issuer, audience-specific token exchange, user session, CSRF, trusted origin, role, purpose, facility/cell/patient scopes and relevant consent. Do not bypass or log raw tokens.
5. **BFF policy:** Does the endpoint exist at `apps/web/app/api/**`? Is its exact method/path/filter allowlisted, and does it enforce bounded body, idempotency and origin policy?
6. **Java service:** Find controller then service/aggregate; inspect logs by correlation reference. Validate OpenAPI schema and request/response status conventions. The browser cannot be the source of tenant/patient authority.
7. **Database:** Confirm **transaction committed** under the restricted runtime role, unique migration version, correct scoped RLS and version. Verify row and audit/outbox/inbox where required. Never cure it by granting table-owner superuser privileges.
8. **Read model:** Verify GET reads authoritative persisted data after refresh/re-login. If writing succeeded but UI is stale, inspect cache invalidation, poll/subscription and projection/event consumer lag.
9. **Cross-module output:** Trace the same persisted patient/encounter/order/claim identifier through the dependent worklist, printable, report or mobile app. Verify approvals and transformations, not only presence.
10. **Failure path:** Retest denied role/patient/cell, consent denial, double submit, conflict, expiry, timeout, unknown outcome, delayed events and retries. Record whether the UI represents them honestly.

### Failure-to-first-source table

| Symptom / code | Most likely first location to check | Do not do |
|---|---|---|
| 200 page with blank/unwired workflow | `[screenId]/page.tsx` fallback and rendered workbench | Add another route or duplicated UI |
| 404 / 405 | `catalog.json` route, BFF path allowlist, HTTP method | Rewrite Java service blindly |
| 401 `identity_denied` | OIDC synthetic issuer, cookie, token exchange, service audience | Turn off identity checking |
| 403 `csrf_denied` | BFF request Origin / CSRF header or cookie | Disable CSRF |
| 403 `service_access_denied` | Real grants, patient/facility scope and purpose/consent | Change all roles to admin |
| 422 `idempotency_key_required` | Client submission header format, duplicate action prevention | Remove idempotency |
| 503 `registry_not_configured` | HTTPS upstream origin and BFF environment | Point browser directly at DB |
| 503 `module_not_authorized` | Explicit runtime development/config gate; do not conflate with security failure | Open the clinical release gate by fiat |
| 503 `registry_unavailable` | TLS edge, service health, upstream timeout, Java logs | Fake a success toast |
| 409 / stale version | Domain optimistic concurrency and explicit conflict UI | Retry irreversible action blindly |
| POST succeeds but refresh loses it | Scoped DB commit, cache/projection, read-after-write | Store fake result in localStorage |
| Other module doesn't receive result | Domain event outbox/inbox or authorized read contract | Copy an independent patient record |
| Report/print shows nothing | Correct document source, template and authorization | Hardcode invoice/clinical values |
| "All tests green" but feature dead | Check E2E `blocked` count, required test execution, real PG and browser steps | Treat route/source presence as acceptance |

A diagnostic report must name the **first failing file, method, status, log correlation and exact reproducible test**. If those are unknown, keep the state `UNDIAGNOSED`, not `DONE`.

## 5. Full module mapping: not one row per screen, but one row per ACTUAL action

For every module, read source-attributed full specification, all module screens and their inherited universal states S00–S13 (UIUX v1.1 section 9), then enumerate:

- each screen's read query, filter, search, pagination, row/detail navigation, sorting and export;
- every button, form, tab, dialog, destructive confirmation, long-running command and state transition;
- report, printable, document verification, signature, history and native/offline actions;
- all EN/FR messages, accessible labels, loading/empty/dirty/denied/offline/conflict/unknown outcome states;
- actor/role, permitted facility/cell, patient/encounter/resource and purpose/consent;
- exact BFF route + method, OpenAPI operation, Java controller/service, transaction/migration, read model and downstream consumer;
- tests proving success + each critical denial, with actual artifacts.

**Use a machine-readable manifest rather than prose handoffs.** This package contains `"wiring guide/tools/medicuria_wiring_gate.py"` and `wiring guide/manifests/patient-registration.template.json`. Keep the script and template in this folder on the reviewed P03 tooling branch; run the checker against a local repository clone, never against patient data. Generate **module-specific** screen inventory from *live* `main`:

```bash
python3 "wiring guide/tools/medicuria_wiring_gate.py" scaffold --module M01 \
  --out "wiring guide/manifests/patient-registration.json"
# Fill in every actual UI action, exact existing code path, endpoint,
# service, DB transaction, tests and evidence. Do not invent values.
python3 "wiring guide/tools/medicuria_wiring_gate.py" check --module M01 \
  --manifest "wiring guide/manifests/patient-registration.json"
```

**Gate behavior:** scaffold always outputs `NOT_VERIFIED`. Check returns nonzero until required action-level metadata, source files and test/evidence fields are supplied; even a passing static manifest reports only `EVIDENCE_METADATA_PRESENT_NEEDS_INDEPENDENT_REVIEW`. It does **not** run your app or certify a feature. Run separate actual runtime tests and independently inspect artifacts. `e2e-summary` rejects `BLOCKED` and `FAIL` results for named EN/FR steps.

**Evidence minimum per action:** screen ID/action/role; existing frontend source path+function; BFF method/route; OpenAPI spec path+operation; Java source path+method; DB migration+transaction; exact-head SHA; command; artifact URL; positive and negative assertions; final DB readback and downstream effect. Record `NOT_APPLICABLE` only with reviewer and reason for genuinely irrelevant media/device/print outputs.

### M01: the first real working vertical slice

Canonical source IDs from `registers/canonical-screens.json`:

| Screen | Required task | Existing entry/routing candidate | Key output to prove |
|---|---|---|---|
| M01-S01 | Patient search | `/workforce/clinical/M01-S01`; `ClinicalReadWorkspace` + `PatientIdentityPanel` | Correct scoped search, no patient existence disclosure on denial |
| M01-S02 | New patient registration | `/workforce/clinical/M01-S02`; `RegistryWorkbench` | Idempotent persisted patient, duplicate match review, durable patient ID |
| M01-S03 | Identity profile | `/workforce/clinical/M01-S03`; read workspace + identity panel | Persisted identifiers/lineage and authorized profile |
| M01-S04 | Demographic correction | `/workforce/clinical/M01-S04`; `RegistryWorkbench` | Correction request, review, version/audit and updated read model |
| M01-S05 | Duplicate review | `/workforce/clinical/M01-S05`; `RegistryWorkbench` | Scoped candidate comparison, negative/false-positive safety |
| M01-S06 | Merge approval/lineage | `/workforce/clinical/M01-S06`; `RegistryWorkbench` | Independent approval where required, history preserved, downstream identifiers remapped safely |

**Confirmed source candidates, not verified full wiring:** `apps/web/components/registry/RegistryWorkbench.tsx`, `PatientIdentityPanel.tsx`, `apps/web/app/api/registry/proxy/[...segments]/route.ts`, `apps/web/lib/registry/proxy-policy`, `services/clinical-core/`. The BFF already imposes HTTPS upstream, allowlisted routes, CSRF/Origin validation, UUID `Idempotency-Key` and request-size limits for POST. Never bypass these to make registration work.

The current `tests/e2e_synthetic_browser.cjs` M01 step creates a synthetic patient and checks the real `patient_master_index` count via PostgreSQL. It is useful **partial evidence**, not proof that S01, S03, S04, S05 and S06 are wired. Create additional real browser/DB tests for the rest before declaring M01 complete.

## 6. Resolve shared prerequisites as narrow contracts, not a giant prerequisite rewrite

| Dependency | When required | Proof before dependent action |
|---|---|---|
| G-S01–G-S03 + M33 | Staff/patient authentication and authorized role/facility/shift | OIDC real synthetic session, audience-bound BFF exchange, deny other role/cell |
| M29 / M39 | Facility/cell context, routing and health | Signed trusted scope, cross-cell negative test, health failure behavior |
| M32 | Consent/purpose and disclosure | Active policy, consent/refusal flows, emergency audit and patient-safe denial |
| M34 | Audit, provenance, outbox | Atomic writes, denials independently logged, consumer/replay verification |
| M30 | Terminology/clinical content | Reviewed versioned catalog, no invented clinical thresholds |
| M38 / mobile | Device/native or offline workflow | Device enrollment, bounded encrypted storage, offline authority expiry, conflict reconciliation |
| M31 | Documents/printables | Persisted source, authorization, signature/verifiability if required, print fidelity |
| M40 | Recovery/durable state | Backup/restore proof for implemented state; operational acceptance later |

These modules remain owned by Newest Claude; the integration lead may review their shared interfaces but may **not implement** those domain modules. If a dependency is absent, record an explicit contract and give it to the proper owner; continue independent module work rather than inserting a bypass placeholder.

## 7. Cross-module journeys — prove real handoffs

Once a vertical module workflow is wired, exercise at least the applicable end-to-end journey, not just one controller test. The 14 canonical journeys in `registers/ui-cross-module-workflow-14.json` are input to the acceptance crosswalk.

**Example hospital journey using synthetic test fixtures:** authorized registration → appointment → triage → encounter/ADT → documentation + observations → medication/lab/imaging where prescribed and safe → ward + nursing → pharmacy/stock → billing/insurance authorization → discharge + verified print → analytics/audit. Do not invent clinical decisions, automatically approve orders or discharge, or fabricate external-provider responses.

Verify at each edge: **same patient/encounter IDs, correct facility/cell, exact persisted state, permission and consent, ordered events, outbox/inbox retries, idempotency and human approvals**. Where the next module is not ready, mark the handoff `BLOCKED` and queue its owner; do not fake downstream success.

## 8. UI/UX and native integration must be functionally clean

- The design already has a defined UIUX v1.1: **reuse existing components and tokens**, do not do a second redesign. Verify consistent spacing, no overlap/overflow, no color collision/glow, accurate icons, adequate tap targets and keyboard focus.
- All 261 distinct screen IDs must render their **correct meaningful task surface**; 200 responses, placeholder cards, a route directory and `UnintegratedScreen` do not qualify.
- Apply S00–S13 as appropriate. Specifically test unknown outcome after timed-out irreversible operation; never offer "retry" without checking whether command committed.
- EN/FR for controls, errors, date/time, units, accessibility labels, printable status, and long French labels. Preserve canonical clinical codes, don't silently convert medication values.
- Tablet/desktop/small-screen and keyboard/screen reader checks; long true clinical tables may scroll locally, not force page-wide sideways scrolling.
- Staff/patient mobile source roots: `apps/staff-mobile`, `apps/patient-mobile` (currently Expo 54). Test actual device or emulator and secure storage, permissions, reconnect, deferred sync, expiration, conflicts and notification handling. `npm run typecheck -w @medicuria/staff-mobile` / patient equivalent check types only, not device runtime.
- Documents must use persisted approved source, appropriate signature/QR verification if specified, EN/FR, printer-safe grayscale and valid status. Screenshots alone are not document-function evidence.

## 9. Integration & PR policy: small safe changes

1. **Owner opens a fresh branch from current main**. Before editing, compare existing source, merged PRs and preserved historical branches. Ancestry alone is not semantic survival.
2. **Exclusive file lease** with file path, owner, module, branch, base SHA, anticipated migration version and lease scope. No two writers co-edit `apps/web/app/workforce/clinical/[screenId]/page.tsx`, app shell, BFF shared policy, `services/*/db/**` or global registers.
3. **One narrow missing-delta PR to current `main`** per module wiring slice, with any necessary API + DB + UI + translation + tests in that same branch. Cross-module interface changes require lead and both owners' review. Never stack on another module PR.
4. **Real tests before merge:** Node/Next build, Java 25 unit/integration, PG 18.6 restricted role/FORCE RLS and idempotency/concurrency, browser EN/FR, mobile where applicable, migration uniqueness, cross-module contract regression, clinical safeguards.
5. **Acceptance accounting in same PR:** `registers/acceptance/modules/<fileStem>.json` plus shared/platform when touched, `python3 tools/refresh_acceptance_status.py --write`, validators and evidence at immutable head SHA. Do not equate evidence metadata with execution or certification.
6. **Integrator verifies exact-head CI and reviews all required checks, review threads, shared files, version collisions, source survival and ownership**, then merges only green, nonconflicting work. Refresh latest main and retest affected integration journeys. If CI fails or required evidence is absent, **hold** and repair, not force merge.
7. **Never delete branches or overwrite unique history.** New remote branches since the 141-branch snapshot (PR #178 baseline; PR #189 audit) need semantic delta review before treating content as integrated. Preserve M16 PR #179 source, repair history in PR #199.

### Required minimum handoff (copy to a PR; fill actual values)

```text
MODULE / OWNER / WORKER SLOT:
LATEST BASE MAIN SHA / EXACT PR HEAD SHA:
EXISTING SOURCE REVIEWED (paths + historical refs):
FILE LEASES / SHARED CONTRACTS / MIGRATION IDS:
CANONICAL SCREENS: X/Y meaningful workflows completed:
SCREEN ACTIONS: verified A/B, broken C, blocked D (with action IDs):
BFF→Java→PG18.6→authoritative reread / outbox→consumer: proof:
E2E EN/FR summary: PASS n / FAIL n / BLOCKED n; artifact URL:
RESTRICTED-ROLE RLS / PATIENT / CELL / CONSENT NEGATIVE TESTS:
RESPONSIVE / ACCESSIBILITY / PRINT / NATIVE APPLICABILITY:
ALL REQUIRED EXACT-HEAD CHECKS (run IDs and conclusions):
UNIMPLEMENTED INTERNAL WORK (exact path and behavior, named owner):
EXTERNAL DEPENDENCIES (provider/clinical policy, safe gate):
RESULT: WIRING_INCOMPLETE | EVIDENCE_REVIEW_PENDING | ENGINEERING_WIRED
CLINICAL CERTIFICATION: NOT STARTED (separate later phase)
```

## 10. Completion gate: four separate statuses, no inflation

| State | Meaning | Can proceed? |
|---|---|---|
| `WIRING_INCOMPLETE` | Any action has no real handler/service/DB/UI, test fails, missing downstream event, or external input unbound | Repair affected action; parallel independent module work may continue |
| `EVIDENCE_REVIEW_PENDING` | Apparent runtime operation but missing exact-head proof, full scope, human review, or linked tests | Do not mark engineering complete |
| `ENGINEERING_WIRED` | All specified internal functionality truly implemented; all applicable runtime and negative tests pass; all required screens, reports and integrations evidenced; external items transparently tracked and are not misrepresented as complete | Candidate for post-build certification planning, not a hospital deployment |
| `CERTIFIED_FOR_DEPLOYMENT` | Independent clinical, privacy, institutional, operational, regulatory and deployment acceptance after entire build | **Never set in this wiring phase** |

For strict **"build EVERYTHING before certification"** policy, do not declare the entire platform *build-complete* while a required external connector or device integration is untested or blocked: distinguish *internal engineering code complete* from *integration verified against real provider/hardware*. An adapter that fails closed is safe but not a verified end-to-end partner integration. If provider access cannot be obtained, document precisely that the full-build acceptance gate is still blocked. Certification can be separately scheduled, but no premature production claim.

## 11. Executable review checklist and initial batch

**First P03/shared integration checkpoint:** stabilize synthetic E2E setup (without destructive operation on non-disposable data), app shell routes and session flow, and 12 shared screens; freeze cross-module interface contracts. Reconcile old Issue #71 gate policy texts without granting unauthorized access.

**First owner module: M01** in Original Claude lane. Screen S02 real registration is the existing E2E seed; add and prove S01 search, S03 profile, S04 correction, S05 duplicate review, S06 merge/lineage, and their hidden/secondary actions, EN/FR and denials. Do not count the existing registration browser test as 6/6 screens. Link output to M02 and M04 synthetic journeys. Once module action evidence is genuinely complete and exact-head PR green, merge under integration lead. Next: M02/M03/M04/M05/M06 with true upstream handoffs; other Claude may proceed with independent owned modules without shared-file collisions.

**Each failing step receives a reproducible ticket**: module/screen/action, base SHA, branch/head, request/method/status, failing layer/file, synthetic fixture ID (no PHI), expected vs actual outcome, correlation trace, test command, artifact, owner and single next repair. No more "wire everything" PRs or status reports without a first broken edge.

## 12. Disposition of earlier v1.0 gaps

This v2.0 adds: (1) actual repo entrypoints and route exceptions; (2) launch and synthetic TLS E2E; (3) first-broken-link diagnosis; (4) explicit shared dependencies; (5) per-action inventory; (6) full BFF/OpenAPI/Java/PG contract; (7) downstream/outbox verification; (8) serialized integration, parallel independent owner work; (9) all 12 shared screens; (10) real PG restricted-role testing; (11) synthetic data; (12) clean UI state + EN/FR; (13) print/report; (14) native/offline; (15) external partner gates; (16) noninflated evidence statuses; (17) GitHub Issue #71 and control-file reconciliation.

**Important remaining engineering work:** Merely supplying this guide, the inventory helper or the M01 skeleton is not a MEDICURIA source change or verified wiring. Owners must execute commands against the live checkout, fix actual broken links and attach artifacts. The accompanying helper cannot substitute for running real tests. All files in this package are candidates for a reviewed integration-only PR; do not present them as already merged or deployed.