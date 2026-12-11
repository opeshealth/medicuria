# Continue MEDICURIA from current main

**Current owner assignment:** read the [full UI/UX and specialty completion instructions](docs/engineering/CLAUDE-UIUX-SPECIALTY-COMPLETION-INSTRUCTIONS.md). They include the latest correction: real operational pages with readable addresses and names, never specification codes such as `/M02` in staff navigation. Continue from current main and verify the actual installed build.

The complete UI/UX and specialty specifications are now in this repository. No ChatGPT attachment or account is needed. Start with the [specification index](docs/specifications/medicuria-2026-12-05/README.md).

The [clean public URL follow-up](docs/engineering/CLEAN-PUBLIC-URLS-HANDOFF-2026-12-05.md) extends the original workforce routing fix to catalogues, document templates and bare coded bookmarks. Reuse that implementation; verify the installed version before rebuilding anything.

## Starting point

Pull the latest `main` from https://github.com/opeshealth/medicuria. The implementation checkpoint for this handoff is `0c8087abf16ba90e89dc57b610ac907505512798`, which contains merged PRs #528–#532. Compare with current main before editing; preserve newer work.

Read these current implementation reports before using the older source pins and instructions inside the imported package:

1. [UI/UX implementation and test evidence](docs/engineering/UIUX-IMPLEMENTATION-2026-12-05.md).
2. [Styling, specialty integration and concrete remaining work](docs/engineering/STYLING-SPECIALTY-INTEGRATION-2026-12-05.md).
3. [M17 integration gate handoff](docs/program/m17/INTEGRATION_GATE_HANDOFF.md).
4. [Shared engineering handoff](docs/program/MEDICURIA_MULTI_CHAT_HANDOFF.md), `AGENTS.md`, and the applicable acceptance registers.

## Continue the implementation

- Use the full master UI/UX v2.4 and M17 framework v1.0 for the remaining screen and specialty contracts. The v2.2 presentation baseline is also included for traceability. Keep existing architecture, scoped authorization, privacy, clinical ownership and release controls.
- Audit actual source against each requirement; extend completed components and workflows. Do not regenerate existing modules or count route shells as delivery.
- The shared styling, human-readable navigation, dialog behavior, typed renderer and specialty safety fixes already exist on main. **Do not reapply the archived E1abc2 patch or stack earlier patches.** Original package source pins, local-check results and Fable instructions describe an earlier checkpoint, not the current repository state.
- Complete the remaining 20 connected specialty workspaces and their approved field schemas, terminology, owner choices, authorized reads/writes, receipts and corrections. The inventory contains 60 stages and 381 field groups; three groups in P02/P19 remain unbound, and 186 groups propose owner links. Verify and implement real owner interfaces; do not invent clinical protocols, approval evidence or production substitutes for missing authority.
- Preserve the existing 40-module and 261-screen identities unless a coordinated scope change updates their registers. The twelve proposed new clinics remain inactive until their dependencies and activation requirements are satisfied.
- Test changed behavior with the existing Node, browser, Python and PostgreSQL lanes referenced by the reports. Run the full production build and security recheck, then the installed authenticated matrix: 23 roles, EN/FR, real task clicks, owner-service responses, responsive layouts and accessibility. The anonymous navigation option does not validate signed-in workflows. Native 200% zoom remains outstanding.
- Continue independent work when an external dependency is unavailable, recording the precise missing schema, binding, credential or acceptance evidence. Preserve fail-closed behavior. Do not enable or dispatch GitHub Actions without a new owner instruction; retain `[skip ci]` for commits as directed by the existing workflow policy.
- Commit and push reviewable changes, preserve prior work, and keep the implementation reports current. A merge or passing source test does not establish hospital deployment or clinical acceptance.

The laboratory and diagnostic imaging request samples now follow the ordering fields in M11-S02 and M12-S02. The change is tracked in the laboratory, imaging and forms acceptance registers.

## Last verified engineering evidence

PR #532's final application source passed the 1,376-page production web build, TypeScript, 548 Node checks, 42 standalone browser programs and CodeQL with no new alerts. The report also records compiled catalogue, anonymous navigation, deployment-manager and print checks. These results belong to that tested source; rerun affected checks after changes. Installed authenticated workflows, real-device/assistive-technology acceptance and full specialty commissioning remain incomplete.

This handoff publishes specifications and continuation instructions. It does not claim additional application functionality or grant clinical release approval.
