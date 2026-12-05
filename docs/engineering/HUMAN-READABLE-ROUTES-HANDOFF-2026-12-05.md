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

## Follow-up: automated review and clinical-context preservation
Codex P1 review finding: https://github.com/opeshealth/medicuria/pull/531#discussion_r4810189581. Fixed in `26b3e8bea174b84e3b283fc4d9bccfe102206301`: the existing M05 and M04 shell handoff handlers resolve registered named or legacy destinations instead of matching obsolete address prefixes. The origin, credential, query and fragment rejection checks remain; existing patient/encounter validation, storage lifetime, session checks, BFF reauthorization and clinical gates are not relaxed. Regression fixtures are reconciled in `6524459056e2329838d258b0814f8ec4f4a249e1`. The isolated exact helper body, using six registered-route fixtures and native Node v22.16.0 URL parsing, passed 53 assertions (18 valid destination cases, 30 invalid/foreign/query/fragment/credential cases, five invalid or unrelated inputs). This is not evidence that the whole branch compiles or the React/browser suites pass.

CodeQL separately flagged the existing cleartext sessionStorage handoff at https://github.com/opeshealth/medicuria/pull/531#discussion_r4810188390. Base and branch comparison confirms the flagged write existed at `3b869748`; this PR originally changed the link target only. Follow-up below supersedes the earlier unchanged-storage statement. The scanner finding remains open pending independent confirmation. No actual patient data was used in the isolated checks.

Claude: include `node tests/m04_clinical_entry.browser.mjs`, `node tests/m04_encounter_workspace_navigation.browser.mjs`, `node tests/m04_encounter_overview_context.browser.mjs`, `node tests/m05_to_m06_handoff.browser.mjs`, `node tests/m13_queue_context.browser.mjs`, `node tests/m13_pharmacy_workspace.browser.mjs`, and `node tests/portal_triage_locale.browser.mjs` in local verification, alongside the earlier handoff commands. No CI dispatch. Review the exact current PR head, not a prior commit. Do not treat this follow-up as installed-demo evidence.


## Final implementation pass — clinical context and retained route regressions
Commit `e0f9c4c2c12f286b1e4dea54513e7ef9a1fa1889`: removed the flagged M05 clinical-context storage writes, including the legacy start-note writer. The replacement uses one-use, 15-minute, session-bound in-memory navigation. It purges the two retired keys without restoring unbound contents, rejects missing/changed sessions, clears on pagehide and explicit record-context changes, and does not store identifiers or draft text in an address or browser storage. Every destination still uses its existing server authorization, consent and cell scope checks. Deliberate behavior: a reload or new tab requires selecting the clinical record again. The existing operations CSRF cookie is used only as a continuity signal, never as authority; without it the hint is refused. Other domain storage is outside this finding's scope.

Isolated native Node v22.16.0 evidence: 12 tests passed, 0 failed, covering exact Git blob SHA validation for task-context.ts (`db9840659535dea439c1485724fb774b4cd740da`) and observation-handoff.ts (`2a16a4d91b7d2b1114a8003712dd75d62dbc8eaa`), one-use behavior, expiry, invalid clocks and contexts, stale sender/session switch, no cookie, explicit clear/pagehide, legacy key cleanup, no persistent reads or writes, and validated UUID copying. The catalogue route lookup was a synthetic six-screen fixture. This is not a full repository build, React/browser result or CodeQL re-scan.

Commit `344c3ec5dcec7754da90e022ab4b41ebd43f81c4`: reconciled 11 existing module regression test files with the canonical named route functions, retaining their other assertions. Follow-up also covers compact code ranges in static specification labels and exact destination assertions in the installed browser test. Local build, complete browser verification, scanner confirmation and merge still pending. No manual CI dispatch; all commits carry [skip ci]. GitHub checkout from the chat runtime is blocked by DNS resolution and the local hospital demo is not accessible here. Claude should deploy and verify the exact latest PR head, including the existing note-editor persistence fixture and task handoff browser tests. Do not infer production or clinical acceptance.
