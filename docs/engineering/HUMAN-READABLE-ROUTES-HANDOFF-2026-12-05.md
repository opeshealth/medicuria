# Human-readable workforce navigation — Claude deployment handoff

Repository: https://github.com/opeshealth/medicuria
PR: https://github.com/opeshealth/medicuria/pull/531
Branch: `work/chatgpt-human-readable-workforce-routes`
Base: `3b86974892ed9493a40fd59ba9d61d67ea61fe11`
Last source-code verification head: `6a7c374d6782e725c11e5ee7848a0f9ecade31d0` (browser-test and handoff commit follows).

## Changes
All 40 canonical modules and 261 canonical screen identities are retained. English slugs are registered once; existing labels remain bilingual. Staff role homes are plain URLs, legacy addresses redirect and the original server renderers and authority boundaries remain in place. The patient portal retains its separate namespace; the existing supplementary programme pages remain outside the 261-screen count. No CSS, sign-in API, service API, database migration or Issue #71 release gate was changed. Existing document-template identifiers are not clinical screen identifiers.

## Verification
Independent source-level checks on the last source head: 16 check groups passed, including 261 unique named and coded-screen route cases, 42 home paths, 66 additional alias paths, 182 settings owner references, identical base screen/module records except slugs and identical backend/grant metadata. The connector evaluator used a restricted URL/query shim; this is not a Next build or browser result.
All commits carry [skip ci] per owner instruction. Do not manually trigger GitHub Actions. Full compile, installed browser and pre-existing route-sensitive test assertions remain to be verified.

## Deploy to synthetic local demo
Claude: fetch this branch and use the existing installed-demo build and deployment procedure for https://medicuria.hospital:13443. Use a clean worktree; do not reset local changes. Resolve the exact PR head from GitHub, inspect the complete changed-file list with `git diff --name-only 3b869748...HEAD`, and preserve all module ownership, service contracts and clinical gates.

Run:
```sh
npm run test:navigation:plain
npm run check:registers
npm run test:navigation:plain:browser
```
Also run the repository's existing web typecheck/build and navigation regression suite using its pinned toolchain. The new browser test covers 261 legacy screen redirects, legacy home and catalogue aliases, 522 anonymous bilingual named screen visits, all 23 demo sign-ins in both languages, and visible tile links for doctor, nurse, reception and billing. Do not remove real clinical terminology or change API addresses to satisfy a presentation assertion. Record exact-head results, fix any genuine regressions and review before merging. Source inventory is not clinical acceptance.
