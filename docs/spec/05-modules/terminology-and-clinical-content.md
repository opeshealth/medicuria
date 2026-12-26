# Terminology and clinical content

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Holds formularies, terminologies and clinical rule packages with versions, approval and rollback, and hosts the governance service of Issue #71.

## Who uses it

- The medical director, records office and IT administrator. Pharmacists propose and approve medicine content.
- Jobs with its pages in their menu: IT administrator, Medical director, Medical records officer.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A list (medicines, diagnoses, units) is imported and checked.
- Another person than the author approves each formulary entry. This is not a setting.
- Who approves a rule package is a setting (`m30.rulePackageApproval`).
- An approved version is switched on. The old one is kept and can be brought back.
- Each decision keeps the version it used.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Terminology browser | `/workforce/clinical-content/terminology-browser` | System, version, code, display, synonyms, mappings and licensing metadata | Inspect concept |
| Formulary editor | `/workforce/clinical-content/formulary-editor` | Product, formulation, permitted routes, restrictions and effective version | Submit formulary change |
| Clinical rule package workbench | `/workforce/clinical-content/clinical-rule-package-workbench` | Package version, rule inventory, dependencies, provenance and approval status | Open validation results |
| Content validation and approval | `/workforce/clinical-content/content-validation-and-approval` | Test cases, mappings, golden results, unresolved failures and clinical sign-off | Approve content package |
| Content activation and rollback | `/workforce/clinical-content/content-activation-and-rollback` | Target cell, current and proposed versions, impact, schedule and rollback evidence | Activate approved package |

## Settings

3 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m30.governance.approvalMaxDays` | Longest review validity (days) | `366` | on a page |
| `m30.governance.competencyMaxDays` | Longest competency validity (days) | `1096` | on a page |
| `m30.rulePackageApproval` | Who writes and approves the prescribing rule package | `THREE_JOBS` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-content-core. Contract: 1 file, 59 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (27, in the database of clinical-content-core, schema `medicuria_content`): every table.
- Sends: own outbox, only counted by analytics-feed; active packages are read through content-client.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Prescribing (M08) uses the formulary and rules. The consultation (M05) uses the ICD-10 list.
- The medicine and stock lists can never be deleted; the database refuses it.

## Not built or not proven

- The content itself is the hospital's: nothing here is clinically approved by this project.
- The hospital must load its lists before prescribing works.
- None of the 42 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
