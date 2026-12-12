# READ FIRST: what we are building (12 December 2026)

Read [docs/WHAT-WE-ARE-BUILDING.md](docs/WHAT-WE-ARE-BUILDING.md) before any work. It sets the product, the mandatory stack (Java with Spring Boot, and PostgreSQL), the deliverables, which document wins, and the one-folder, one-repository and cleanup rules. **It supersedes every conflicting instruction below**, including older UI/UX version, screen count, ownership, branch and folder rules. The blocks below are kept as history and detail. Clinical, security and release controls stay in force.

---

# CURRENT OWNER COMPLETION ASSIGNMENT — 2026-12-05

Read [the full Claude UI/UX and specialty completion instructions](docs/engineering/CLAUDE-UIUX-SPECIALTY-COMPLETION-INSTRUCTIONS.md) and [CLAUDE_CONTINUE.md](CLAUDE_CONTINUE.md). This is the current owner-authorized engineering assignment, including real operational pages and human-readable addresses instead of staff-visible specification codes. Preserve concurrent work and existing clinical/security release controls.

# CONTROLLING UI/UX DESIGN AUTHORITY — 2026-12-05

Owner directive: MEDICURIA Master UI/UX Design v2.2 supersedes v1.1 for presentation, layout, composition, interaction and visual acceptance. Existing clinical architecture, RBAC, security, persistence, acceptance evidence and release gates remain controlling. Do not revert newer compliant work or duplicate routes.

Read the complete v2.2 design artifacts before implementing any affected screen:
- [Markdown](docs/specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md)
- [JSON](docs/specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.json)
- [Traceability audit](docs/specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_UIUX_Traceability_Audit_v2.2.md)

The complete files now reside in this repository. The [specification index](docs/specifications/medicuria-2026-12-05/README.md) also contains master v2.4, the M17 specialty framework v1.0, visual references and the original complete handoff archive. Read [CLAUDE_CONTINUE.md](CLAUDE_CONTINUE.md) before using archived patches or source pins: PRs #528–#532 are already merged. Original file identities and hashes are recorded in the source manifest. If a required contract is genuinely absent, do not invent it. Apply shared design tokens and preserve stable IDs, actual permission checks, owner-confirmed API contracts and clinical controls. All 1518 planned scenarios start NOT_RUN; no completion credit without executed evidence. Dark theme remains preview-only pending independent review. No force-push or blanket legacy replacement.

The canonical repository is https://github.com/opeshealth/medicuria. This directive does not transfer domain ownership from current agents. Shared frontend integration must be coordinated with active module workers.

---

**Product name update, 2 December 2026.** The platform is Medicuria. Its website is https://medicuria.com and its repository is https://github.com/opeshealth/medicuria.

# ACCEPTANCE SOURCE EXTRACTION OVERRIDE — 2026-11-08

In addition to `registers/acceptance/modules/<fileStem>.json`, every Claude worker and reviewer **MUST read** `registers/acceptance/specifications/<fileStem>.json`, `registers/acceptance/specifications/platform.json`, `registers/acceptance/specifications/dispatch.json`, and the original complete architecture v2.1 / UIUX v1.1 before changing module functionality. Source-extracted requirements are marked unverified by default; no module is production-accepted by source presence, a PR merge, green CI, or extraction count. Use `python3 tools/verify_spec_extraction.py` alongside canonical module acceptance validation. The 40 specs include all 249 module screens (including M17's 24 specialty pages), source-line citations, journeys, risks and print outputs; human whole-spec review is still required. Preserve Issue #71 gates and existing exclusive two-Claude 20/20 ownership. Do not rewrite existing code, erase human test evidence, or invent independent clinical clearance.

---

# MANDATORY ACCEPTANCE-EVIDENCE RULE — 2026-11-08

Before claiming a module is complete, each agent MUST read `docs/quality/MODULE_ACCEPTANCE_POLICY.md`, `registers/acceptance/platform.json` and `registers/acceptance/modules/<fileStem>.json` for its exclusive module. Extract **all** requirements from the entire architecture v2.1 and UIUX v1.1 beyond the seeded baseline; set `coverageComplete` only after independent whole-spec traceability review. Record real test evidence at an immutable head SHA, with command, artifact URL, environment and reviewer. In the SAME PR as changed behavior, update that module's matrix and acceptance status, run `python3 tools/verify_module_acceptance.py` and run the exact-head CI. A merged PR, source path, route shell, green unit tests or checklist score is NOT acceptance. Never claim production readiness or override Issue #71 independent clinical authorization. Integration lead merges only reviewed code and checks current `main` verification; repository-wide release requires separate operational/clinical approvals.

---

# AUTHORITATIVE EXCLUSIVE TWO-CLAUDE MODULE OWNERSHIP — 2026-11-08

**Current instruction: supersedes ALL earlier 35/2/3, 11/9/10/10, and previous original/newest Claude/Codex/ChatGPT module ownership maps in this file and in historical GitHub comments.** Latest source of truth: `registers/production-completion-ownership-40-v1.json`; execution brief in [GitHub Issue #175](https://github.com/opeshealth/medicuria/issues/175).

- **Original Claude:** M01–M13, M21–M27 (exactly 20).
- **Newest Claude:** M14–M20, M28–M40 (exactly 20).
- **No third agent owns or builds any of the 40 domain modules.** Codex is paused for domain development pending a new explicit instruction. ChatGPT is integration/review/merge coordinator, P03/shared architectural authority, not an additional module implementation owner.
- **Each Claude runs at most ten module-specific subagents when its actual runtime supports that number.** Each worker owns one active module at a time and then takes the next module from its exclusive queue; current worker schedule is machine-readable in `workerPools`. Do not assume that writing a schedule automatically launches a worker.
- **Start from the latest canonical `main`, NOT a stale historical branch; inspect closed/merged branch work and unique files before editing.** Existing screens, services, forms, printables, OpenAPI contracts, SQL, migrations, device SDKs and tests must be retained and extended only where incomplete; never regenerate the platform.
- **One module = one owner and one active PR/worker in its lane.** A module may use shared source such as `services/clinical-core` or `services/operations-core`; the two Claude coordinators MUST serialize edits of shared files with explicit file leases and agree narrow integration contracts before changes. Do not overwrite a parallel worker's changes. No stacked PR base: each new PR targets `main`; integrate verified work regularly.
- **Completion** means full architecture v2.1 + UIUX v1.1 requirement-to-source coverage, working authorized API↔PostgreSQL 18.6↔web/mobile↔forms/reports/printables, real scoped RLS tests, browser/device tests, EN/FR, robust security/clinical safety, outbox/inbox and recovery as applicable. CI success alone cannot certify module or hospital production readiness.
- **Fourteen previously source-UNKNOWN modules (M07–M15,M17–M20,M36)** remain under independent Issue #71 source-attribution review. Recovery and detailed audit are allowed immediately, but new high-risk clinical functionality requires documented external authorization. If clinical rule, legal consent, third-party credential, identity service or medical device is unavailable, keep safe fail-closed adapters/negative tests, record evidence and continue other authorized work; no fabricated approval.
- **Integration lead** reviews unique diffs against latest `main`, verifies exact-head CI and migration version uniqueness, merges clean PRs, and publishes updated remaining requirements. `main` is the sole canonical production engineering branch. Historical branches remain preserved; do not force-merge incompatible histories.
- Do not promise background workers unless the actual Claude runner supports autonomous agents and is kept running.

---

# CURRENT OWNERSHIP OVERRIDE AFTER FULL PR CONSOLIDATION — 2026-11-08

**Supersedes earlier owner rosters and checkpoint-based assignments in this file.** Canonical coordination: [Issue #151](https://github.com/opeshealth/medicuria/issues/151). All 5 remaining PRs #146/#147/#149/#150/#133 are merged into `main` at `24712bd86a1b6af6d6314b6b1686eb9e374a75fc` (refresh live main). **No mass module rebuilding**: complete only verified missing functionality from full architecture v2.1 and UIUX v1.1. Original Claude #1 pauses and hands off. **Newest Claude #2 owns source completion for 35 modules**: M01–M23 except M24 and M28, plus M25–M27, M29–M32, M34–M38 (excluding M33), totaling 35. **Codex owns only M24 and M28**. **ChatGPT integration lead owns M33, M39, M40 and P03/shared cross-module integration and PR merges.** For clarity, the exact machine-readable source of truth is `registers/production-completion-ownership-40-v1.json`. **14 UNKNOWN attribution modules M07–M15, M17–M20, M36 still need Issue #71 independent human review before any new high-risk implementation; source recovery and exhaustive requirements mapping are immediately authorized.** Never self-authorize clinical approvals, create duplicate domain source, manufacture issuer or provider, or report tests-only work as a finished production module.

---
# MANDATORY CURRENT EXECUTION OVERRIDE — COMPLETE PRODUCTION FUNCTIONALITY (2026-11-08)

**Before any task, read GitHub Issue [#135](https://github.com/opeshealth/medicuria/issues/135) in full.** This all-agent mandate supersedes any earlier issue text suggesting that 30 checkpoints, 600 checkpoint dossiers, route stubs, test-only PRs, UI shells, isolated source contributions, or CI success alone are full module delivery.

For each exclusively assigned module, read the **entire** `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md` and `docs/authority/MEDICURIA_UIUX_Master_v1.1.md`; extract **every** required workflow, entity, field, state transition, permission, API, persistence operation, screen action, dialog, form, report, printout, EN/FR and runtime integration. Implement **all genuinely missing production behavior**, extending the existing codebase without duplicating it. Keep working through internal engineering gaps rather than stopping at a checklist count. Test actual PostgreSQL 18.6 restricted roles/FORCE RLS, Java 25, web/native as appropriate, negative cases and real workflow integration. Preserve safe fail-closed gates when external inputs are missing, document blockers and continue independent work. Certification is later, but patient safety, privacy, auth, audit and integrity are not waived.

**Active exclusive owners:** original Claude M01/M02/M04/M05/M06/M16 (then M26); second Claude M37 (then M38); Codex M28 (then M24); ChatGPT cross-module/operations/P03/M03/M39/M40 integration. Current source/PR ownership must be rechecked against latest main before any edits. Fourteen UNKNOWN modules (M07–M15, M17–M20, M36) remain behind Issue #71 independent source/human review. Follow Issue #132 for handoffs. Never overwrite concurrent PRs, self-certify, inflate completion or regenerate built modules/screens.

---

# Mandatory integration and no-duplication policy (2026-11-07)
This is the MEDICURIA **source-of-truth** integration policy for ChatGPT, Claude, Codex, Copilot and local contributors.
Its authoritative production-code baseline is `main` once the reconciliation PR merges. Do not use a private chat as a substitute for live repository evidence.

1. Before **every** new workstream, fetch current `origin/main`, open PRs, integration branches, existing service paths, canonical 40-module and 261-screen registers, relevant API contracts, migrations, tests and `registers/production-source-ledger-2026-11-07.json`.
2. Determine exact code owner and existing implementation with `git grep` and branch/commit comparison. Never regenerate already built screens, modules, forms, printables, APIs, migrations, translations, adapters or workflows. Continue existing code with surgical edits, or clearly document why replacement is necessary.
3. The **only** canonical staff workstation URL is `/workforce/<area>/<screen-slug>`; role homes are `/workforce/<role-home>`. Patient portal workstations retain `/portal/patient/<screen-slug>`. Stable English slugs and role-home names are registered in `registers/canonical-screens.json` and `registers/canonical-modules.json`; EN/FR labels come from the generated catalogue. All 261 existing coded addresses and retired aliases must redirect to their registered plain addresses; coded query selectors are compatibility-only. No screen/module IDs in visible page names, catalogue/directory labels, or new navigation links. Do not create duplicate screens or change any authorization, patient/tenant scope, API path or Issue #71 release gate.
4. Use branches for concurrent work, but do not leave built code perpetually in isolated PR stacks. Reconcile, test, merge and update main after each verified source change, unless it would break existing runtime security/integrity. Do not merge incompatible or unreviewed code silently.
5. Claude/ChatGPT/Codex handoffs must record current branch, full commit SHA, exact changed files, module IDs, per-screen IDs, CI run, unresolved authority gaps, and any migration impacts in the repository. A chat-to-chat message is not evidence that a different model received the handoff.
6. Distinguish **source-integrated** from **institutionally deployed, operationally accepted, and certified**. Certification is a later phase; no software build, synthetic database test, pull request merge or screen render alone constitutes legal/clinical authorization. Never bypass RBAC, OIDC, patient consent, tenant isolation, audit/outbox, data integrity or patient-safety gates to accelerate integration.
7. On conflicting versions, resolve explicitly against the authoritative architecture, latest verified code and regression tests; preserve historical commits and record the chosen version. No force push or deletion of a collaborator's work.

---
# MEDICURIA cross-workstream instructions

This repository is developed in multiple ChatGPT and engineering conversations. **Before any code changes, read [docs/program/MEDICURIA_MULTI_CHAT_HANDOFF.md](docs/program/MEDICURIA_MULTI_CHAT_HANDOFF.md)**, [docs/program/PHASES.md](docs/program/PHASES.md), and the canonical source/batch/screen registers.

**Product memory:** Before planning or changing product scope, clinical workflows, stack, brand, or UX, also read [docs/program/MEDICURIA_PROJECT_MEMORY_AND_VISION.md](docs/program/MEDICURIA_PROJECT_MEMORY_AND_VISION.md). It preserves the wider OPES digital-health vision and established decisions; authoritative architecture v2.1, UI/UX v1.1, live code and actual evidence take precedence over memory.

1. Fetch and verify the newest `main` commit, check the Library `/MEDICURIA/MEDICURIA_CURRENT.zip` against its SHA-256, and compare the other workstream's checkpoint before selecting the next work. The handoff file can be stale.
2. Never overwrite work from another chat, duplicate a batch ID, or overwrite the canonical cumulative archive without reconciling independent changes.
3. Keep development branches separate; record base commit, implemented batches, changed paths, real test evidence and next unreserved batch in the shared handoff on every execution.
4. Exactly **40 canonical modules and 261 screens**; preserve authorized clinical navigation, safety and patient/tenant scoping. Formal certification is deferred but safety controls must not be bypassed.
5. Target up to **60 meaningful, individually verified engineering batches** when requested; report the true count. An unrun or failing test is not a pass.
6. Publish GitHub commit/PR links, Library checkpoint SHA, and a readable handoff after each run so other workstreams can synchronize. No automated direct messaging to other ChatGPT chats is assumed.

Do not claim GitHub pushes, release qualification, clinical acceptance, or cross-chat notifications without a confirmed action.

Module register and wiring filenames use the stable, human-readable `fileStem` from `registers/canonical-modules.json`. Module and screen IDs inside these files remain the traceability keys.
