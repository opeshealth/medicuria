# MEDICURIA — Complete Application Wiring, Integration and Functional Acceptance Standard v3.0

**Build-first, evidence-first | 10 November 2026 | P03 integration authority | NOT clinical certification**

**Canonical repository:** `exerateanalytical/medicuria`. **Source inspection baseline:** main `153ee02941e1f4074e2eb3751a38c4cf12eb86ea`, re-fetch before each assignment. Normative product sources: `AGENTS.md`, Issue #175, `registers/production-completion-ownership-40-v1.json`, `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md`, `docs/authority/MEDICURIA_UIUX_Master_v1.1.md`, `docs/quality/MODULE_ACCEPTANCE_POLICY.md`, `registers/acceptance/specifications/`, `registers/acceptance/modules/`, `registers/canonical-screens.json`, and Issue #132. This guide supplements rather than overwrites clinical and regulatory requirements.

**Purpose:** Finish **40 integrated modules, 261 distinct screens (12 shared + 249 module-specific), all secondary actions, 14 registered cross-module journeys, applicable forms/printables, and staff/patient mobile behavior** in one usable software application *before* formal certification. Engineering tests are not certification. A 'full app' means correct real service execution, not just colorful routes or screenshots.

## 1. Product-owner decision and boundaries

- Product owner authorized development of **all 40 modules**, including 14 formerly source-unknown modules. Prior Issue #71 restriction on **starting implementation** was superseded; no permission bypass, unsafe clinical workflow activation, human clinical rule invention, acceptance shortcut, or hospital release is authorized. Existing `AGENTS.md`, owner manifest, module gates and CI still need conflict-resolution in a separately reviewed P03 control-plane PR; until then, prove actual environment behavior, do not comment out safety conditions.
- **Original Claude:** M01–M13 and M21–M27. **Newest Claude:** M14–M20 and M28–M40. One owner per module, up to 10 genuine sequential module workers per coordinator per `workerPools`. Codex and ChatGPT integration lead **do not** implement clinical/operational domain modules. Integration lead owns shared contracts, P03, CI, integration, exclusive shared-file lease coordination and safe merges.
- **One complete working workflow at a time per worker**, not one static page at a time and not a 261-page rewrite. Different workers may proceed on disjoint modules while **shared files and integration transitions are serialized**. Upstream and downstream module interfaces must be negotiated through versioned contracts, not fake UI adapters.
- **No-loss:** Never delete old branches, force-push, rewrite history, erase distinct source, override newer migrations with obsolete versions or mark historical source integrated merely because no PR is open. Compare semantic deltas against the 141-branch baseline and new branches since PR #178/#189 before modifying prior work.
- **Synthetic development data only.** Formal independent clinical, institutional, security/regulatory and infrastructure certification follows functional implementation, and real patient deployment follows those approvals. Clinical safeguards, RLS, consent, audit, integrity and tests are mandatory now.

## 2. Real architecture and the wiring chain

```text
Real staff/patient login + selected authorized facility/role/shift (G screens, M33/M29)
    ↓
App-shell catalog route (workforce / patient / platform) + real component
    ↓
Handler/validation/state/locale → same-origin Next.js BFF route
    ↓
Audience-bound service token + CSRF/origin check + bounded request + authorization
    ↓
OpenAPI operation / Java 25 controller → domain policy → aggregate/transaction
    ↓
PG 18.6 restricted runtime role → correct scoped FORCE RLS + durable audit/outbox
    ↓
Authoritative response/version + read-after-write/projection refresh
    ↓
Other authorized module consumer + print/report/mobile/notification as specified
    ↓
Real browser + DB + denial/concurrency/failure evidence at exact immutable SHA
```

**Do not assume uniform URLs.** `apps/web/lib/app-shell/catalog.json` is the route map: most clinical screens use `/workforce/clinical/<ID>`; patient portal M18 uses `/portal/patient`; revenue M19 may use fragments like `/workforce/revenue/billing#S01` (fragment ≠ route). `apps/web/app/workforce/clinical/[screenId]/page.tsx` can still render `UnintegratedScreen`. `HTTP 200`, a menu entry or a React component in Git is **not proof of action wiring**.

**Actual source roots:** `apps/web`, `apps/staff-mobile`, `apps/patient-mobile`, `services/clinical-core`, `services/operations-core`, `services/scheduling-core`, `services/identity`, additional `services/*`, `contracts/openapi`, `contracts/events`, `registers`, `deploy/synthetic`, `tests`, `.github/workflows`. Pin to actual repo packages, not imagined upgrades: inspected web Next.js 16.4.5, React 19.3.1; Expo 54 / RN 0.81.4 in mobile; npm 10.9.2 root; PG 18.6 synthetic stack; Java 25 target subject to individual POM verification.

## 3. Bootstrap the *correct* executable test environment

The base Compose stack in `deploy/synthetic/compose.yaml` **deliberately disables staff login**. It is not a valid demonstration of full browser wiring. Use the **TLS E2E overlay** so identity, BFF, API, Postgres and a browser can be exercised together.

```bash
# On a disposable local clone, in the repository root:
git fetch origin main
git status --short
git rev-parse origin/main
python3 tools/check_duplicate_migration_versions.py
python3 tools/verify_spec_extraction.py
python3 tools/verify_acceptance_crosswalk.py
python3 tools/verify_module_acceptance.py
npm ci
npm run check
npm run build -w @medicuria/web

# WARNING: this script runs docker compose down -v on project medicuria-synthetic.
# It DESTROYS that disposable project's local volumes. Never use for live data.
bash deploy/synthetic/e2e/up-e2e.sh

docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml ps
docker compose -f deploy/synthetic/compose.yaml -f deploy/synthetic/compose.e2e.yaml logs --tail 80 web clinical-core oidc-issuer
```

Current runner `tests/e2e_synthetic_browser.cjs` is source-implemented for **M01–M06 and M21 only**; scope is incomplete even for these modules. It depends on system Chrome/Chromium and installed `playwright-core` (CI pins 1.48.2). On a configured test machine:

```bash
export PLAYWRIGHT_CORE_PATH="$PWD/node_modules/playwright-core"
export CHROME_PATH="/usr/bin/google-chrome"   # replace with actual browser path
node tests/e2e_synthetic_browser.cjs --lang both --steps M01
python3 'wiring guide/tools/wiring_v3.py' e2e-gate --summary e2e-synthetic-results/summary.json --required M01
```

**Critical:** existing E2E script may exit **0 even when `BLOCKED` > 0**. v3 `e2e-gate` fails any `FAIL`, `BLOCKED`, non-PASS row, count mismatch, or missing EN/FR pass for requested implemented steps. E2E step PASS is still **not all-screen or module acceptance**.

## 4. Full inventory: source-derive 40 manifests + shared screens (zero false progress)

Version 3 adds `wiring guide/tools/wiring_v3.py`, *41 initial manifests* under `wiring guide/manifests/` (SHARED and M01–M40), and `wiring guide/dependencies.v3.json`. These are **UNVERIFIED work inventories, not implementation**. If any manifests are absent, generate strictly from current source:

```bash
python3 'wiring guide/tools/wiring_v3.py' scaffold
python3 'wiring guide/tools/wiring_v3.py' audit --mode structure
# After a module owner fills actions and supplies real artifacts:
python3 'wiring guide/tools/wiring_v3.py' audit --mode proof --module M01
```

`scaffold` will never overwrite an existing manifest with evidence. `audit --mode structure` checks 40 modules + 12 shared, all 261 IDs exactly once, existing navigation catalog mapping, primary action inventory and 14 applicable journey IDs. It intentionally permits `NOT_VERIFIED` states. `audit --mode proof` instead rejects unresolved actions, missing source/test details and failing or blocked E2E summaries; a passing static proof audit means **metadata is ready for independent review**, NOT clinical certification or runtime acceptance. Future CI can enforce actual full test matrix separately.

**Every canonical screen must inventory more than its primary CTA:** list queries, filters, sorting, pagination, record links, tabs, buttons, forms, validation, dialogs, confirmation, audit/history, drafts, reports, prints, exports, downloads, uploads, retries, denied/offline states, locale switches and relevant native actions. Each action has stable ID, type (READ/WRITE/NAVIGATE/REPORT/PRINT/SIGN/MOBILE/OFFLINE/EVENT/LOCAL), exact UI handler and backend chain where applicable, actor/scope, success + denial test, command, artifact and exact tested SHA. Do not manufacture controller/database paths for pure client-side navigation; explain `NOT_APPLICABLE` with reviewer. The checker requires explicit inventory review before evidence approval.

### First owner slice — M01 patient identity

| Screen | Actual source path candidate / route | Mandatory behavior to prove |
|---|---|---|
| M01-S01 search | `ClinicalReadWorkspace`, `PatientIdentityPanel` | Authorized patient lookup, disallowed patient-existence leakage, stable context |
| M01-S02 registration | `RegistryWorkbench`, `/api/registry/proxy/[...segments]` | Duplicate check, idempotent create, persisted patient, authoritative ID |
| M01-S03 identity profile | read workspace + identity panel | Scoped read + identifiers/version/lineage |
| M01-S04 correction | `RegistryWorkbench` | Verified correction, consent/purpose/approval where relevant, audit, refreshed result |
| M01-S05 duplicate review | `RegistryWorkbench` | Patient matching evidence, false-positive controls, restricted comparison |
| M01-S06 merge/lineage | `RegistryWorkbench` | Reviewed approval, immutable history, reversible lineage, cross-module reference integrity |

M01's existing browser test currently proves **registration + a PostgreSQL patient table readback only**. It does not prove six complete screens, all secondary actions, merge/unmerge or downstream handoffs. The owner must fill missing tests, not invent an E2E pass.

## 5. Dependency contracts are explicit, versioned and owned

**Initial planning graph:** `wiring guide/dependencies.v3.json`. The dependencies are design-derived and marked `PENDING_SOURCE_CONTRACT_REVIEW`, not verified interface implementations. Every dependency must be converted by its *owning* agent into a contract containing producer/consumer, event or endpoint, payload/schema version, authorization scope, failure behavior, idempotency/correlation, acceptance test and exact source paths. Do not create a second patient, encounter, medication or claim authority in a downstream module.

Minimum shared foundation:

- **M33** identity, service audience and role/shift grants; **M29/M39** facility/cell selection, routing/fencing; **M32** purpose/consent/disclosure; **M34** durable audit and denial logging.
- **M30** versioned clinical terminology/rules; **M31** document templates, signatures and release verification; **M35** interoperable partner contracts; **M37** notification delivery vs clinical acknowledgment; **M38** offline ownership/sync; **M40** recovery/failover.
- Shared G-S01…G-S12 require real role-dependent permissions and ready/loading/denied/offline/unknown-outcome states. An administrator is not inherently authorized to view clinical content.

When a dependency is missing, create a bounded contract issue with producer, consumer, failing request, owner and next action. The independent module owner can work on other safe tasks; no fake successful upstream adapter is allowed. Never let the integration lead reassign ownership by editing someone else's domain module.

## 6. Validate end-to-end hospital journeys — 14 registered maps

`registers/ui-cross-module-workflow-14.json` contains **navigation-flow definitions**, not tests of shared data consistency. For each journey W01–W14, implement a **real synthetic multi-service journey** with same subject/patient, encounter, facility and version across participants; verified object identity and authored approvals; read-after-write; events/outbox/inbox; recovery; and legitimate failure branches.

Example: register → schedule → triage → encounter/ADT → note/vitals → medication/lab/imaging → nursing/ward → dispensing → revenue/insurance → discharge/print → audit/analytics. Do not hard-code a clinical recommendation or auto-approve a transfusion, prescription, identity merge or discharge merely to make tests pass.

**Cross-module proof:** provider event payload and schema, tenant/patient IDs, consumed inbox offset, idempotency and replay, eventual state deadline (defined by contract), UI visibility, denial/wrong-cell negative case, timeout/duplicate/cancel race and rollback/compensating state. `EVIDENCE_RECORDED` in a manifest with no test command/artifact is incomplete. The 14 journey IDs on each module's manifest are *scope indicators*, not proof of execution.

## 7. Full visual/UI/UX functionality and 261-screen accounting

Each of the 261 screen IDs must have **its own meaningful task**; an identical page served at nine patient portal IDs is not distinct functioning unless its navigation/deep-link state takes the user to each required task. Test in browser with real synthetic auth for authorized, denied, empty, loading, dirty, validation error, confirmed, stale, conflict, unknown outcome, service error, offline and retired/not-found as applicable (UIUX universal S00–S13).

Inspect the 26 reusable components and 12 dialog patterns specified by UIUX v1.1; verify actual usage, keyboard and screen reader, accessible names, visible focus, consistent icons, tap size, breakpoints, no overlapping controls, dark/light mode if implemented, no color collision/glow, scanner/clipboard where applicable. Test English and French including 40% longer French labels, dates/units/currency, status tags and printable messages. Visual screenshots alone cannot prove actions.

**Screen acceptance record:** actual route, rendered implementation branch (not `UnintegratedScreen`), each permitted secondary action, network request, correct persisted state, permission negatives, responsive/a11y and language proof, user-journey link, screenshot/video artifact, exact source/head and reviewer.

## 8. Forms, reports, documents and printables

At minimum audit the 18 canonical printable outputs and the expanded document catalog at `registers/hospital-document-template-catalog-v1.json`. For each form/print: source record/version, actor authority, patient/encounter link, generated snapshot digest, template revision, status, signatures when required, QR verification/revocation logic where specified, EN/FR and accessible monochrome print. Verify browser print and PDF output against committed synthetic data, with layout break/pages and denied export negatives. No uncontrolled patient-data URLs, no inventing lab results, financial balances or signatures. Template presence ≠ generated valid document.

## 9. Native mobile and offline

Both `apps/staff-mobile` and `apps/patient-mobile` are part of completion. TypeScript typecheck is insufficient. Exercise Expo build/device or emulator, login/session expiry, consent/proxy access, deep links, secure storage, permissions, push registration/ack, bounded offline reads/writes, loss of connection, clock skew, owner epoch, conflict & reconciliation, device migration/revocation and cross-device state consistency. Clinical data must never enter unencrypted localStorage, ordinary analytics or unrestricted offline caches. Mark unavailable provider/hardware integration **external unverified** rather than silently pass.

## 10. Patient safety, privacy, RLS and incident behavior remain development gates

For clinical commands, test wrong-patient, wrong-cell/facility, role/ABAC, consent, emergency escalation, stale medication/allergy safety, duplicate dosing, blood unit identity, duplicate billing, discharge preconditions, race after cancellation, unknown outcomes and idempotent retries. On PG 18.6: run with the **non-owner restricted runtime role**, assert FORCE RLS behavior and tenant cell scoping in a pooled-connection scenario, unique migration versions and transaction rollback + outbox atomicity. Test safety revision locking/ordering, not just success status.

Use signed, versioned safety decisions from the domain owner; do **not** invent clinical thresholds or auto-approve anything. No fake hospital production approvals in manifest, seed fixture or CI.

## 11. Failure diagnosis: repair the first broken link, not the whole module

| Symptom | First grounded check | Re-test proof |
|---|---|---|
| 200 page but nothing works | Route catalog → `[screenId]/page.tsx` → `UnintegratedScreen`/component | Actual handler action emits expected request |
| Blank table | BFF query/filter/allowed scope → Java read → RLS → UI transform | Authoritative synthetic records visible after refresh |
| Button inert | DOM handler, validation, disabled state, network console | Request with method, body, correlation and response |
| 401/403 | Synthetic OIDC audience/exchange, CSRF/Origin, role/patient/cell, consent | Expected authorized pass AND unauthorized denial |
| 404/405 | Next.js route, BFF allowlist, Java controller method | Contract parity and real operation |
| 422 idempotency | Header UUID, body bounds, validation rules | One durable effect per repeat submission |
| 409/412 conflict | Version/lock and explicit UI state | Competing update does not corrupt state |
| 500 or 503 | Docker service health, TLS edge, Java exception, migration/RLS error | Retried trace after actual fix; no permissive bypass |
| POST success, refresh empty | Commit, model/projection, cache invalidation | New login sees same authorized result |
| Downstream missing | Outbox publisher → broker → inbox → projection | Same event observed once, replay safe |
| Print blank | Source snapshot, template/revision, authorization | Correct verifiable output + denied export |
| Tests green but flow dead | Compare required test inventory with runner steps and BLOCKED rows | All required workflow/negative tests run |

A repair ticket must give module/screen/action ID, source SHA, actual failing URL+method/status, first failing layer/file, expected/actual, synthetic fixture, correlation (never raw token/PHI), failing test, responsible owner and exact next fix. Never rewrite Java/Next just because a browser shows 503 until config, identity and safety gates are diagnosed.

## 12. Reproducible evidence and CI pipeline

**Three separate levels of proof:**

1. **STRUCTURE:** `wiring_v3.py audit --mode structure` validates 41 manifests against the true 261 screen IDs, routes and 14 journey mappings. It passes with honest UNVERIFIED starter manifests. It must be mandatory for changes to `wiring guide/**`.
2. **PER-MODULE PROOF REVIEW:** `wiring_v3.py audit --mode proof --module MXX` rejects unknown actions, missing source chain/artefacts, absent EN/FR, negative-permission or RLS evidence and unresolved journeys. Its success means evidence **submitted**, not proven to be true; the reviewer still verifies attached tests and artifacts.
3. **RUNTIME:** real Java/PG/browser/native tests with exact-head workflow check runs and artifacts; `e2e-gate` fails on BLOCKED unlike the legacy runner. Run actual `.github/workflows` module-specific checks, migration uniqueness, acceptance crosswalk and specs. **Never declare a module complete on static proof alone.**

`wiring-guide-v3.yml` adds a PR structure/checker self-test job and **manual dispatch-only** M01/M02/M03/M04/M05/M06/M21 browser exercise. The latter is not 40-module coverage. Expand executable E2E to all screen actions; only then make module proofs mandatory on affected module PRs. Avoid imposing an always-failing 40-module 'proof' gate while manifests remain legitimately unverified.

Evidence record must include: requirement ID, action ID, exact sha, source paths, test command, test environment/tools version, response/DB/event verification, negative assertion, actual artifact HTTPS URL, named independent reviewer, unresolved external provider truth. All tests at PR **exact head**, rerun impacted journeys after main advances. Historical check success does not validate another SHA.

## 13. Build-phase acceptance: explicit incomplete states and signoff boundary

| State | Strict meaning |
|---|---|
| `NOT_VERIFIED` | Planned route/action only; no runtime claim |
| `BROKEN` / `MISSING` | Known broken connection or absent behavior |
| `BLOCKED_EXTERNAL` | External service/hardware/policy unavailable, safe adapter refuses; NOT complete |
| `EVIDENCE_RECORDED` | Actual tests and paths named but independent review still required |
| `ENGINEERING_WIRED` | Separate authoritative acceptance process independently verified **all** required actions, runtimes, negative tests, reports, native and cross-module behavior against exact SHA |
| `CERTIFIED_FOR_DEPLOYMENT` | Never set by this build-phase system; reserved for later independent process |

The v3 checker deliberately refuses to certify `ENGINEERING_WIRED`. The authoritative module acceptance ledger and human whole-spec review remain separate. **The project enters formal certification only after engineering build completion over all modules and shared/tenant workflows; actual hospital use requires its own approvals.** An external connector untested against the real provider/hardware is not complete merely because its emulator passes.

## 14. Concrete day-one sequence for Claude and integration lead

1. **P03 integrator** reviews the PR without merging unverified code; applies `wiring-guide-v3.yml` to draft PR, checks syntax and parser tests, verifies 41 UNVERIFIED manifests match current `main`. Reconciles Issue #71 *development* permission without disabling actual runtime safety or production-release denial.
2. **Original Claude M01 owner** reads existing M01 real sources, first repairs a single broken M01-S02 registration chain using TLS synthetic E2E as needed; then works through patient search, identity profile, correction, review, merge lineage and secondary actions. Adds E2E assertions to real database, scope, error, EN/FR and cross-module consumers. Updates M01 manifest and canonical acceptance matrix **in the same module PR**.
3. **Newest Claude** works independently on owned modules with no shared-file overlap, starting by stabilizing M29/M33/M32/M34 dependency contracts with P03 coordination. One owner, one module, one file writer at a time.
4. **Integration lead** merges only exact-head green, clean, source-preserving PRs, refreshes `main`, reruns impacted integration workflows and posts exact outcomes to Issue #132. No assumption that GitHub comments launch Claude workers.
5. Repeat, moving to M02 and the other modules according to actual dependency order. The 14 W journeys and full 261 screen action matrix become verifiable only as the domain owners implement the missing tests and functionality.

### Explicit limitations of this release

This v3 package **creates a complete inventory and executable structural checker, not 40 implemented workflows**. The 41 generated manifests intentionally begin unverified; existing E2E runner still covers only M01–M06 and M21 partially. Provider/hardware tests, independent reviewers and full staging rollout are not fabricated. Only repository CI and actual test execution can establish functional success. No GitHub PR is production-complete by publication alone.