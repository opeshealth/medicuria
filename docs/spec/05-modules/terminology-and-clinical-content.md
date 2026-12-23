# Terminology and clinical content

**State:** Built; not accepted. Checked against the code on 23 December 2026. Clinical content must be approved by the hospital. All modules: [module table](README.md).

## Purpose

Holds formularies, terminologies and clinical rule packages with versions, approval and rollback, and hosts the Issue #71 governance service.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Medical director.
- Users named in the source architecture: Clinical informaticist; clinical approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Terminology browser | `/workforce/clinical-content/terminology-browser` | System, version, code, display, synonyms, mappings and licensing metadata | Inspect concept |
| Formulary editor | `/workforce/clinical-content/formulary-editor` | Product, formulation, permitted routes, restrictions and effective version | Submit formulary change |
| Clinical rule package workbench | `/workforce/clinical-content/clinical-rule-package-workbench` | Package version, rule inventory, dependencies, provenance and approval status | Open validation results |
| Content validation and approval | `/workforce/clinical-content/content-validation-and-approval` | Test cases, mappings, golden results, unresolved failures and clinical sign-off | Approve content package |
| Content activation and rollback | `/workforce/clinical-content/content-activation-and-rollback` | Target cell, current and proposed versions, impact, schedule and rollback evidence | Activate approved package |

## Main workflows

- Life cycle: imported → validated → clinically approved → activated → retired/rolled back; version pinned per decision.
- Import, validate, approve, activate and monitor; immutable versions and approved rollback are required.
- The Cameroon national formulary can be loaded.
- Drug reference and hospital stock lists are never deleted; database triggers refuse deletion.

## Settings

Made from the settings register on 23 December 2026 (3 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m30.governance.approvalMaxDays` | Longest review validity (days) | `366` | Yes |
| `m30.governance.competencyMaxDays` | Longest competency validity (days) | `1096` | Yes |
| `m30.rulePackageApproval` | Who writes and approves the prescribing rule package | `THREE_JOBS` | Yes |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Incorrect unit/dose/rule.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-content-core. Contract: 1 file, 59 operations, 59 with a described answer.
- Acceptance: 0 of 42 items in `registers/acceptance/modules/terminology-and-clinical-content.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- One pharmacist importing a drug list cannot make it usable: formulary entries need a second approver and activator today (see Settings).
- Emits events with the catering module's prefix (bug).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M30 |
| File stem | terminology-and-clinical-content |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m30-content-v1.yaml` |
| Screens | M30-S01, M30-S02, M30-S03, M30-S04, M30-S05 |
| Requirement IDs (`registers/acceptance/specifications/terminology-and-clinical-content.json`) | M30-SPEC-LIFECYCLE, M30-UX-PERSONAS, M30-UX-WORKFLOW, M30-S01-FIELDS, M30-S01-ACTION, M30-S02-FIELDS, M30-S02-ACTION, M30-S03-FIELDS, M30-S03-ACTION, M30-S04-FIELDS, M30-S04-ACTION, M30-S05-FIELDS, M30-S05-ACTION, M30-SAFETY-H04, M30-UX01, M30-UX02, M30-UX03, M30-UX04, M30-UX05, M30-UX06, M30-UX07, M30-UX08, M30-UX09, M30-UX10, M30-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-H04 |
| Other acceptance items (`registers/acceptance/modules/terminology-and-clinical-content.json`) | M30-LIFECYCLE, M30-GATE-FUNCTIONAL, M30-GATE-API, M30-GATE-DATABASE, M30-GATE-WEB, M30-GATE-NATIVE, M30-GATE-SECURITY, M30-GATE-RELIABILITY, M30-GATE-INTEGRATION, M30-GATE-REPORTS, M30-GATE-OPERATIONS, M30-GATE-CLINICAL |
