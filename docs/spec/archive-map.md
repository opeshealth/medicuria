# Archive map

Where the content of every older specification document now lives, and what happens to the old file. **Nothing has been moved yet (24 December 2026)**; the older pages that are wrong now carry a line at the top that points here; the moves are a separate pull request (step 4 of the plan), and any deletion needs the owner's yes first.

Actions:

- **Archive:** move to `docs/archive/specs-2026/` with a banner "Historical, superseded by docs/spec (13 December 2026)". Nothing in CI reads these.
- **Keep, CI reads it:** stays where it is, unchanged (or with a top banner only where CI matches strings, not lines).
- **Keep as record:** a current engineering or evidence record; the spec links to it.
- **Delete (ask first):** a duplicate or a document wholly replaced; git history keeps it.

## Rules and top-level documents

| Old document | Content now in | Action |
|---|---|---|
| `AGENTS.md` (sections from 2 November to 5 December) | New `AGENTS.md` (separate change); product decisions in [00-product.md](00-product.md) | Replace |
| `CLAUDE_CONTINUE.md` | `AGENTS.md`; nothing product-related remains | Delete (ask first) |
| `docs/WHAT-WE-ARE-BUILDING.md` | [00-product.md](00-product.md) (sections 1, 3, 4), [01-architecture.md](01-architecture.md) (section 2), [03-ui.md](03-ui.md) (section 5), [06-quality-and-release.md](06-quality-and-release.md) (section 6); folder and cleanup rules in `AGENTS.md` | Reduce to a pointer to `docs/spec/README.md`; fix its line 3 precedence |
| `docs/engineering/CLAUDE-UIUX-SPECIALTY-COMPLETION-INSTRUCTIONS.md` | Readable-address rule in [03-ui.md](03-ui.md) §3 | Archive |
| `docs/program/MEDICURIA_MULTI_CHAT_HANDOFF.md` | Process history only | Keep, CI reads it (three tests match fixed strings); add a top banner |
| `docs/program/MEDICURIA_PROJECT_MEMORY_AND_VISION.md` | Vision paragraphs in [00-product.md](00-product.md) | Archive |
| `docs/program/PHASES.md` | [06-quality-and-release.md](06-quality-and-release.md) §2 (order of work) | Archive with banner (a one-off tool reads it; fix the four README links) |
| `docs/program/STATUS.md` | Module state lines in [05-modules/](05-modules/README.md) | Replace with a pointer to `05-modules/README.md` |
| `docs/program/MEDICURIA_EXECUTION_POLICY_30_BATCHES_2026-11-04.md`, `BATCH_PROTOCOL.md`, `MEDICURIA_SPECIFICATIONS_PUSH_REGISTER.md`, `SECOND_COMPUTER_BRIEF.md`, `CANONICAL_261_APPLICATION_ROUTE_COVERAGE_2026-11-05.md`, `NAVIGATION_AND_VISUAL_GATES.md` | Superseded by `AGENTS.md`; screen list in the screen register | Archive |
| `docs/status/CURRENT.md` and the version status notes | History | Leave (or archive) |

## Architecture and backend

| Old document | Content now in | Action |
|---|---|---|
| `docs/authority/MEDICURIA_Platform_Architecture_v2.1.md` | [01-architecture.md](01-architecture.md), [02-api.md](02-api.md), [06-quality-and-release.md](06-quality-and-release.md), module files | Keep, CI reads it (frozen; see `docs/authority/README.md`) |
| `docs/engineering/backend-target-architecture-plan-2026-12-12.md` | [01-architecture.md](01-architecture.md), [02-api.md](02-api.md), [04-configuration.md](04-configuration.md) §3 | Keep as record (the engineering plan) |
| `docs/engineering/clinical-core-spring-boot-migration.md` | Linked from [01-architecture.md](01-architecture.md) | Keep as record |
| `docs/authority/MEDICURIA_STABLE_RELEASE_POLICY_2026-11-06.md` | Version pins in [01-architecture.md](01-architecture.md) §1 | Keep, CI reads it |
| `docs/architecture/decisions/ADR-M38-*`, `ADR-M39-*`, `ADR-M40-*` | Linked from [01-architecture.md](01-architecture.md) | Keep (may move to `docs/spec/adr/` later) |
| `docs/engineering/first-delivery-triage-to-consultation.md` | [triage and emergency intake](05-modules/triage-and-emergency-intake.md), [clinical notes](05-modules/clinical-notes-and-diagnoses.md) | Keep as record (evidence) |
| `docs/engineering/db-policy-findings-2026-12-11.md` | Database rules in [01-architecture.md](01-architecture.md) §3 | Keep, CI reads it |
| `docs/engineering/GO_LIVE_GAPS_2026-12-06.md` | [06-quality-and-release.md](06-quality-and-release.md) §5 and §9; module gaps | Archive after the owner reviews this set |
| `docs/engineering/M03_TRIAGE_v0.5x*`, `P07_LONGITUDINAL_v0.6x*` | History | Archive (keep paths if the one-off tools must stay runnable) |

## UI and UX

| Old document | Content now in | Action |
|---|---|---|
| `docs/authority/MEDICURIA_UIUX_Master_v1.1.md` | Screens in module files; look in [03-ui.md](03-ui.md) | Keep, CI reads it (frozen) |
| `docs/authority/MEDICURIA_Master_Styling_v3.0.md` | [03-ui.md](03-ui.md) §1–§8 | Archive after `AGENTS.md` §6 points at 03-ui (comment reference only in one test) |
| `docs/ui/UI_RULES.md` | [03-ui.md](03-ui.md) §3–§8 | Archive (update the two test comments) |
| `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_FABLE_Master_UIUX_Design_v2.4.md` and `.json` | [03-ui.md](03-ui.md) where it agrees; screen layouts per module; 182 settings list to reconcile in [04-configuration.md](04-configuration.md); 1,518 scenarios as optional backlog in [06-quality-and-release.md](06-quality-and-release.md) | Archive |
| `docs/specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md` and `.json` | Replaced by v2.4 | Delete (ask first) |
| `docs/specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_UIUX_Traceability_Audit_v2.2.md` | Same file exists in `package/specifications/` (same SHA-256) | Delete one copy (ask first) |
| `.../package/specifications/MEDICURIA_M17_Specialty_Framework_v1.0.md` and `package/MEDICURIA_M17_Specialty_Framework_v1.0.json` | [specialty clinical packages](05-modules/specialty-clinical-packages.md) (eight packages in scope, twelve proposals as backlog) | Archive |
| `.../package/specifications/MEDICURIA_M17_E1c1_Field_Readiness.json` | `registers/m17-*` are the live data | Archive |
| `.../package/specifications/MEDICURIA_WP14_Hospital_Scope_Audit.md` and `_Register.json` | Scope gaps in [00-product.md](00-product.md) and module gaps | Archive |
| `.../package/specifications/MEDICURIA_UIUX_Design_Reaudit_v2.1.md`, `MEDICURIA_UIUX_Traceability_Evidence_v2.2.json` | Superseded by v2.4 | Archive |
| `.../package/specifications/MEDICURIA_UIUX_WP01_*`, `MEDICURIA_UIUX_WP02_*` (HTML, PNG, JSON) | WP02 shell picture is the owner's visual reference for [03-ui.md](03-ui.md) | Archive together; fix the path in `tests/uiux_archived_preview_security.browser.mjs` |
| `.../package/` runners, patch, logs, provenance (`START_HERE_FABLE.md`, `MEDICURIA_M17_E1abc2_Integration_Corrected.patch`, `run_integration_gate.py`, `preflight.py`, `verify_bundle.py`, `local-checks/`, `provenance/`, manifests) | Historical integration, already merged | Archive or delete (ask first) |
| `docs/specifications/medicuria-2026-12-05/archive/MEDICURIA_FABLE_COMPLETE_HANDOFF.zip` | Same bytes as `package/` | Delete, or keep it and drop `package/` (ask first) |
| `docs/specifications/medicuria-2026-12-05/README.md`, `SOURCE-MANIFEST.json`, `PREVIEW-SECURITY.md` | This archive map | Archive with the folder |
| `docs/engineering/UIUX-V24-REQUIREMENT-MATRIX-2026-12-05.md` | Gap lists in module files | Archive |
| `docs/engineering/M17-REQUIREMENT-MATRIX-2026-12-05.md` | [specialty clinical packages](05-modules/specialty-clinical-packages.md) | Archive |
| `docs/engineering/UIUX-IMPLEMENTATION-2026-12-05.md`, `STYLING-SPECIALTY-INTEGRATION-2026-12-05.md`, `HUMAN-READABLE-ROUTES-HANDOFF-2026-12-05.md`, `CLEAN-PUBLIC-URLS-HANDOFF-2026-12-05.md`, `INTEGRATION-COORDINATION-2026-12-05.md` | Address rule in [03-ui.md](03-ui.md) §3 | Archive |
| `docs/ui/detail-pages-audit-2026-12.md`, `docs/ui/hidden-ui-audit-2026-12.md` | "Nothing may go missing" inventory: screens listed per module | Archive after their items are checked against the module files |
| `docs/program/styling-2026-12-04/` (203 files) | Styling batch evidence | Archive or delete (ask first) |
| `docs/brand/README.md` and logos and seals | Linked from [03-ui.md](03-ui.md) (printouts) | Keep (used by the web app) |

## Approved feature specifications

| Old document | Content now in | Action |
|---|---|---|
| `docs/specs/SPEC-job-roles.md` | Summarised in [identity and access](05-modules/identity-and-access.md), [01-architecture.md](01-architecture.md) §7, [03-ui.md](03-ui.md) §4 | Move to `docs/spec/features/job-roles.md`; update comment references |
| `docs/specs/SPEC-emergency-access.md` | Summarised in [identity and access](05-modules/identity-and-access.md) | Move to `docs/spec/features/` |
| `docs/specs/SPEC-advanced-audit-log.md` | Summarised in [audit and provenance](05-modules/audit-and-provenance.md) | Move to `docs/spec/features/` |
| `docs/specs/SPEC-staff-id-and-pin.md` and `PLAN-...` | [01-architecture.md](01-architecture.md) §7 | Move the specification to `docs/spec/features/`; fold in and delete the 15-line plan (ask first) |

## API

| Old document | Content now in | Action |
|---|---|---|
| `docs/api/README.md`, `SANDBOX.md`, `triage-to-consultation.md` | Linked from [02-api.md](02-api.md) | Keep, CI reads it (generated and checked) |
| `contracts/openapi/*` | Listed in [02-api.md](02-api.md) §6 | Not a document; stays |
| `docs/program/M02_SCHEDULING_TRANSACTION_CONTRACT.md`, `MOBILE_APP_CONTRACT.md` | [02-api.md](02-api.md); [appointments and scheduling](05-modules/appointments-and-scheduling.md) | Archive |
| `docs/program/MOBILE_APP_REPLAN_2026-12-11.md` | [01-architecture.md](01-architecture.md) §1 (phone apps); patient portal and offline module files | Archive after review |

## Quality, acceptance, release

| Old document | Content now in | Action |
|---|---|---|
| `docs/quality/MODULE_ACCEPTANCE_POLICY.md` | [06-quality-and-release.md](06-quality-and-release.md) §3 | Keep (binding policy, linked) |
| `docs/quality/LOCAL_CI.md` | — | Keep, CI reads it |
| `docs/quality/REAL_CLINICAL_BROWSER_CI_SCOPE.md`, `ACTIONS_MINUTES_SAVINGS.md` | [06-quality-and-release.md](06-quality-and-release.md) §4 | Archive |
| `docs/certification/TRACEABILITY_MATRIX.md` and `.json` | — | Keep, CI reads it |
| `docs/certification/HAZARD_LOG.md`, `STANDARDS_MAP.md`, security and WCAG reviews | Hazards in [06-quality-and-release.md](06-quality-and-release.md) §6 | Keep (linked) |
| `docs/runbooks/M39_*`, `M40_*` | — | Keep, CI reads it |
| `docs/program/mega600/M02_CLINICAL_CORE_QUARANTINE_DECISION_2026-11-08.md`, `M08_RELEASE_TICKET_CONTRACT_2026-11-09.md` | — | Keep, CI reads it; the other 78 mega600 files may be archived |
| `docs/program/reconciliation/`, `docs/program/health-programmes/OWNER_MAP.md`, `docs/recovery/v0271/` | — | Keep, CI reads it |
| M38 threat model | Named by `tests/test_platform_reconciliation.py` as `docs/engineering/M38_THREAT_MODEL.md`, but the file is not on `main` 7a4c9c82a | Find out whether it was lost or never written; nothing to move |
| `docs/program/handoffs/`, `docs/engineering/verification/` | History and evidence | Leave |

## Machine registers that act as specification

All stay where they are; the spec references them by ID.

| Register | Role | Action |
|---|---|---|
| `registers/canonical-modules.json` | The 40 modules | Keep, CI reads it |
| `registers/canonical-screens.json` | The 273 screens | Keep, CI reads it |
| `registers/acceptance/specifications/*.json` | Extracted requirements (the "no loss" ledger) | Keep, CI reads it |
| `registers/acceptance/modules/*.json` | Acceptance matrices | Keep, CI reads it |
| `registers/facility-settings.json` and `facility-settings.d/` | Settings catalogue | Keep, CI reads it |
| `registers/production-completion-ownership-40-v1.json` | Old rosters plus Issue #71 fields | Keep, CI reads it; may add a `status` key |
| `registers/health-programmes.json` | Programme pages | Keep, CI reads it |
| `registers/hospital-document-template-catalog-v1.json`, `registers/m17-*` | Templates, specialty packages | Keep, read at runtime |
| `registers/screen-status-matrix.json`, `module-status-matrix.json`, `phases.json`, `blockers.json`, batch blocker files | Old checkpoint state; stale (contradicts the code) | Keep, CI reads it. Do not quote |
| `wiring-guide/*.md` (wiring standards v2.0, v3.0, navigation wiring v3.1, work orders) | Superseded by `AGENTS.md` | Archive the markdown; the manifests and tools stay (CI reads them) |

## Dropped, with reason

Requirement items of `registers/acceptance/specifications/*.json` that are not carried into a module file. The 8 process rules of `dispatch.json` have no IDs in the register; they are numbered here in register order.

| ID | Rule (summary) | Reason |
|---|---|---|
| DISPATCH-01 | Fetch latest main and read the full specifications before edits | Working rule, not a product requirement; replaced by `AGENTS.md` §3 |
| DISPATCH-02 | Review unattributed paragraphs; never claim automated extraction complete | Replaced by the coverage check in [README.md](README.md) and human review of this set |
| DISPATCH-03 | Record real test evidence per requirement; no fabricated proof | Working rule; kept as policy in [06-quality-and-release.md](06-quality-and-release.md) §3 |
| DISPATCH-04 | Shared-file leases and module ownership between coordinators | Ownership rosters are retired (owner, 12 December); one writer at a time per `AGENTS.md` §3 |
| DISPATCH-05 | Issue #71 modules: documentation only until independent approval | Replaced by the Issue #71 rule in `AGENTS.md` §5 and [06-quality-and-release.md](06-quality-and-release.md) §5 |
| DISPATCH-06 | Update the acceptance matrix in each changed-code pull request | Working rule; kept in [06-quality-and-release.md](06-quality-and-release.md) §3 and enforced by CI |
| DISPATCH-07 | Integration lead runs acceptance and exact-head CI after merge | The integration-lead role is retired; checks run in CI on every pull request ([06-quality-and-release.md](06-quality-and-release.md) §4) |
| DISPATCH-08 | External clinical, regulatory and operational sign-off is a separate human gate | Working rule; kept in [06-quality-and-release.md](06-quality-and-release.md) §1 and §5 |

No module requirement, platform item or screen is dropped.
