# Human-readable workforce navigation — verification and deployment handoff

**Current continuation:** [Four-PR styling and specialty integration](STYLING-SPECIALTY-INTEGRATION-2026-12-05.md). Its source, tests, merge authorization and remaining delivery supersede the earlier navigation-only snapshot below. Installed validation remains required before deployment acceptance.

Repository: https://github.com/opeshealth/medicuria

PR: https://github.com/opeshealth/medicuria/pull/531

Branch: `work/chatgpt-human-readable-workforce-routes`

Base: `3b86974892ed9493a40fd59ba9d61d67ea61fe11`

Verification continuation parent: `05628169206ca6b50326b8edd313066bd66b6f28`

## Earlier navigation-only result

The production web build, TypeScript check, canonical register checks, 499 regression tests and compiled anonymous navigation scan pass. Of the 40 standalone browser programs in the existing UI persistence workflow, 39 pass and one remains blocked by the available browser runtime. Hospital-local deployment and the 23-role installed-demo sign-in matrix remain unverified. PR #531 is deliberately still open; this is not production or clinical certification.

The earlier GitHub checkout/DNS limitation was resolved in this continuation. The hospital-local demo remains unavailable from this runtime. No GitHub Actions workflow was manually dispatched; commits retain `[skip ci]`.

## Changes and boundaries

All 40 canonical modules and 261 canonical screen identities are retained. Staff use named home and screen URLs; old addresses redirect to registered destinations. English slugs remain stable in both display languages. The patient portal keeps its separate namespace and supplementary programme pages remain outside the canonical screen count.

The compiled scan initially found specification labels or coded links on 20 screens. This pass corrects the missed preferences heading/breadcrumb, allergy and medication-administration notices, formulary references, laboratory document/notification labels, imaging appointment labels, emergency-intake labels and encounter links. Populated encounter/nutrition links now use the same route registry. Pharmacy dashboard hints also lose their internal module references in English and French.

No application CSS, backend endpoint, sign-in API, permission grant, database migration or Issue #71 clinical release gate changed in this continuation. Real clinical codes, document-template identifiers and internal screen IDs remain intact. Existing gated-build and uncertified-clinical notices are preserved.

The earlier clinical-context fixes remain in place: one-use, session-bound memory replaces the flagged M05 storage writer, with expiry, pagehide clearing and legacy-key cleanup. The navigation hint is not authority; destination BFF authorization and patient/facility scope still apply. Reloads/new tabs or absent session continuity require record reselection.

## Executed verification

Evidence: [report.json](verification/HUMAN-READABLE-ROUTES-2026-12-05/report.json), [browser-results.json](verification/HUMAN-READABLE-ROUTES-2026-12-05/browser-results.json), [regression.log](verification/HUMAN-READABLE-ROUTES-2026-12-05/regression.log), [build.log](verification/HUMAN-READABLE-ROUTES-2026-12-05/build.log).

The report binds the tested source to the parent commit and SHA-256 hashes of every changed application/test file. Check those hashes when reviewing later documentation-only commits.

| Check | Observed result |
| --- | --- |
| Locked web/UX dependency installation and UX core build | Passed |
| Production Next webpack build | Passed; 1,375 generated pages |
| Web TypeScript check | Passed |
| Combined source/contract/regression suite | 499 passed, 0 failed, 0 skipped; HR and nurse browser flags enabled |
| Plain navigation suite | 51 passed |
| Canonical registers | Passed; 40 modules, 261 screens |
| Compiled named-screen browser visits | 522 passed: 261 screens × English/French |
| Compiled legacy redirects | 261 coded screens, 59 registered aliases, 42 named home redirects passed |
| Standalone browser programs from the UI workflow | 39 passed; native-window/zoom program blocked |
| Signed-in hospital demo matrix | Not run: 23 roles × 2 languages, plus actual task tile clicks |
| Deployment | Not performed or confirmed |

Toolchain: Node 26.14.0, npm 10.9.2, Next 16.4.5, React 19.3.1, Playwright Core 1.58.0 and bundled Chromium 158.0.8127.0. The standalone fixtures use actual React components with synthetic API responses. The anonymous scan uses the compiled Next application. Neither substitutes for the hospital's OIDC/service integration.

The passing browser coverage includes saved-note persistence, encounter/note/observation handoffs, one-use context, modified-click/cancel behavior, patient and facility isolation, denial paths, portal draft guards, HR attendance, pharmacy/laboratory context, dashboard states, language hydration, operations retries, keyboard return focus and native HTML navigation with JavaScript disabled.

## Test harness reconciliation

Historical tests were updated to expect registered named URLs and the already-existing v2.2 typography. Heading and control sizes remain distinct; touch-target checks remain. Font-zero tile overlays are checked for accessible text/labels separately from visible text size. No application style change was made to satisfy a test.

Secure-context fixtures now expose an HTTPS browser origin while forwarding to their local synthetic HTTP server, allowing Chrome to enforce the existing `__Host-` cookie contract. The M05 modified-click test inspects actual one-use memory instead of a removed sessionStorage key. Temporary copied picker modules resolve their real facility-profile helper. Facility-profile and existing role-worklist reads are accounted for without treating them as registry/analytics overview reads; read-only and unrelated-overview suppression assertions remain.

Demo administrator assertions now verify the exact existing grants. Their provenance predates this continuation (`7c049356` and `40419943`); no grants were broadened.

## Security recheck

At parent head `05628169206ca6b50326b8edd313066bd66b6f28`, CodeQL completed successfully with “No new alerts in code changed by this pull request”: https://github.com/opeshealth/medicuria/runs/145664705733. All four language analysis jobs also completed successfully in https://github.com/opeshealth/medicuria/actions/runs/47516960941.

The published source commit `5ec79ac0242b0ae81217f5cf0de2db10679ef622` also completed all four analysis jobs successfully, with CodeQL reporting **No new alerts in code changed by this pull request**: https://github.com/opeshealth/medicuria/runs/145677110973. The machine-readable report records every job. This evidence-only follow-up changes no application or test source. This is a scoped scanner result, not a security certification. No CI was manually dispatched.

## Remaining verification on the installed demo

1. Fetch the latest PR head into a clean worktree, preserving any existing local changes. Verify the source hashes in `report.json`. Use the existing upgrade/deployment procedure for `https://medicuria.hospital:13443`; do not run a destructive synthetic reset against a retained pilot stack.
2. Run the installed browser command below with no subset flag. It must complete all 46 role-home visits and the doctor/nurse/reception/billing tile clicks, including the real synthetic OIDC and service boundaries. The new `--anonymous-only` option explicitly reports `signedInVerification: NOT_RUN`; it is only a diagnostic subset and cannot satisfy this gate.
3. Run the native window/zoom program with full Chrome. The bundled headless shell could not satisfy `Browser.setWindowBounds`/persistent default-zoom assertions. The test remains unchanged and failing here; no device emulation was substituted for real 100%/200% browser zoom.
4. Review the exact published-head security result, complete deployment/health checks and review all remaining evidence before merging. Preserve Issue #71 gates and module ownership.

```sh
npm run test:navigation:plain
npm run check:registers
npm exec --workspace=@medicuria/web -- tsc --noEmit
npm exec --workspace=apps/web -- next build --webpack
# Run browser tests only after the build completes; never rebuild their .next directory concurrently.
npm run test:navigation:plain:browser
node tests/shared_shell_tablet_accessibility.browser.mjs
```

For a compiled web instance without the hospital services, the diagnostic subset is:

```sh
MEDICURIA_UI_BASE_URL=http://127.0.0.1:3218 node tests/human_readable_workforce_routes.browser.mjs --anonymous-only
```

The environment here has neither a reachable `medicuria.hospital` host nor Docker/Podman for the hospital stack. Those missing integration results remain open, not marked passed.
