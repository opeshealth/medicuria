# Styling, specialties and four-PR integration — 5 December 2026

Source candidate: `87b58bfe08f0bdcafcd8ba6ebe056ae49e76d998`. Integration PR: [#531](https://github.com/opeshealth/medicuria/pull/531). This preserves the original heads and histories of #528, #529, #530 and #531 and main `54d3506e4266dcb9601d2ce26f9c54b32da4d4c2`. The user explicitly authorized merging all four. No branch is deleted or force-pushed.

The styling and routing work is integrated with the M17 engineering foundation. **The full specialty rollout is not complete.** The twelve proposed clinics remain inactive; typed clinical forms are not connected to uncommissioned services. Source integration does not change clinical, hospital or production authorization.

## Implemented in this continuation

- Reconcile v2.2 typography, task-first role layouts and plain workforce routes with current main's hospital logo/seal, settings and compact sign-in account selector. All 40 modules and 261 canonical screen identities remain. Retain current branding, account POST contracts and legacy redirects.
- Correct undersized operations guidance and mortuary form values. Preserve the 16px body/form scale, distinct headings and labels, mobile touch targets, bilingual copy and no-glow design. Proposed clinical dark mode remains disabled under the design specification.
- Derive an opaque workspace identity from verified server session and service scopes. Remount workspace content and invalidate dashboard loads when identity, permissions, facility or assignment changes, even when display names are identical. No raw token or grant is exposed by this identity.
- Fence specialty list/detail reads by generation and abort signal; reject late or mismatched episode/package responses. Clear drafts on episode, screen or verified workspace change. Remove clinical forms on authorization failure.
- Retain an unresolved specialty command's original serialized payload and idempotency key in tab memory. Disable competing input, prevent double submission, and offer an explicit exact retry. Do not automatically retry or persist clinical drafts in browser storage. A full browser restart still requires outcome reconciliation at the commissioned service.
- Add a shared, pure typed renderer for TEXT, DECIMAL, DATE, INSTANT, BOOLEAN, ENUM, CODE, REF, OBJECT and LIST. It preserves exact decimal text until JSON encoding, limits collection sizes, supports bilingual nested labels, exposes only supplied owner/code choices, defaults missing access to unavailable, and collapses restricted fields. It does not supply clinical definitions, make clinical decisions, fetch inactive data, grant permission or activate packages.
- Extend the existing regression workflow with the new tests; no manual workflow dispatch or enablement was performed. Correct an existing M30 test's needless regular-expression escapes identified by CodeQL without weakening its literal-import assertion.

## Executed verification

[Machine-readable report](verification/FOUR-PR-INTEGRATION-2026-12-05/report.json), [test logs](verification/FOUR-PR-INTEGRATION-2026-12-05/), [PostgreSQL class/method evidence](verification/FOUR-PR-INTEGRATION-2026-12-05/postgres-results.json).

| Check | Observed result |
|---|---|
| Production Next webpack build | PASS; 1,376 generated pages; TypeScript passed |
| Final integrated Node regression manifest | 476 passed, zero failures/skips, including enabled HR, nurse and sign-in browser checks |
| M30 security-fix regression | 11 passed, zero failures/skips |
| Existing standalone UI browser programs | 39 passed; native zoom program blocked by runtime |
| Specialty safety/layout browser | 509 assertions; 28 existing screen variants, 9 widths, EN/FR; synthetic APIs |
| Typed form browser | 28 assertions; typed values, nesting, list limits, exact decimals, scoped choices, restricted-field and context reset |
| M17 Python contracts with original framework JSON | 113 passed, zero failures/skips |
| PostgreSQL 18.6 + Java 25.0.5.1 | Five real disposable database lanes; 27 JUnit tests, zero failures/errors/skips |
| Compiled anonymous application navigation | 522 bilingual screen visits; 261 coded redirects, 59 aliases and 42 home redirects; zero failures |
| Canonical register/acceptance checks | PASS; 40 modules / 261 screens; no acceptance status upgraded |

The build and 476-test run exercised source `58781ec90d784858051eea15d1249791f2ede8bc`. The final source changes only the M30 test assertion; its 11 tests passed separately. Application, service and migration content is identical. Earlier browser/PG runs remain applicable to unchanged source; final logs and changed-file hashes record the scope. CodeQL's final result is recorded in `report.json`; a completed language analysis alone is not a clean alert result.

The PostgreSQL lanes exercised baseline lifecycle/JWT/Issue-71 gates, populated V104–V106 upgrades, installation expiry/locking/replay, typed transactions and scoped grants, plus the typed lane under a restricted migration owner. The run used native loopback-only PostgreSQL rather than Docker; all records, credentials and databases were disposable/synthetic. JUnit summaries retain actual test names and raw-report hashes without publishing Java environment properties or scratch credentials. The exact local orchestration is retained as evidence, not as a production installer.

## What remains and why

The `/MEDICURIA` project folder was checked again after the user's follow-up. The newest relevant deliverable is version 2 of `MEDICURIA_FABLE_COMPLETE_HANDOFF.zip`; it contains the corrected E1abc2 patch and the same v2.4/M17 v1.0 definitions already incorporated here. No newer approved clinical-definition package appeared in that folder. [Inventory](verification/FOUR-PR-INTEGRATION-2026-12-05/project-folder-recheck.json).

| Remaining delivery | Concrete gap / required next work |
|---|---|
| Clinical definitions | The supplied inventory has 20 packages, 60 stages and 381 field groups. It is explicitly review-only; three groups are unbound (P02/P19). Produce versioned field schemas, units, terminology and clinical policies from reviewed definitions; retain the pinned draft inventory and digest. |
| Owner interfaces | Commission M01 identity, M04 encounter, M33 assignment/privileges, M32 consent/privacy, M30 content/terminology and the 186 proposed owner-linked groups. Unverified authority must continue to refuse. |
| Usable new specialty workspaces | Complete authorized typed read projections and field masking, owner choice feeds, save/receipt/correction integration, specialty-specific widgets and all 20 bound workspaces. The new shared renderer is not a claim that these workspaces are finished. |
| Installed application acceptance | Run all 23 roles in EN/FR (46 homes), authenticated task clicks, live owner-service flows and deployment/health checks on the retained hospital installation. This environment cannot reach `https://medicuria.hospital:13443`. |
| Native zoom/device review | Run `tests/shared_shell_tablet_accessibility.browser.mjs` in desktop Chrome with real 100%/200% window zoom. Bundled headless Chrome lacks the native window support; full Chrome 158 launch was blocked by the runtime's Unix-socket policy. No emulated pass replaces it. Complete the remaining installed/device/assistive-technology matrix. |
| Independent clinical acceptance | Issue #71, source attribution, qualified protocol review, real scoped owner evidence and hospital authorization remain open. No new code allowlist, clinical grant or acceptance flag is enabled. |

Use the retained installation and migration procedure; do not reset a pilot database. For source checks, use the exact files listed in `regression-files.json`, the existing M17 JUnit classes in the PostgreSQL evidence and the repository's opt-in CI flags. On the installed stack run `npm run test:navigation:plain:browser` **without** `--anonymous-only`. The anonymous option explicitly reports signed-in verification `NOT_RUN`.
