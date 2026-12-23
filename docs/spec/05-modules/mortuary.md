# Mortuary

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/13-death-and-mortuary.md). All modules: [module table](README.md).

## Purpose

Receives the deceased, confirms identity, keeps custody and storage records, and releases the body with documented approval.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Medical records officer, Mortuary attendant.
- The department-head tick adds this module's approval powers for: Doctor, Mortuary attendant.
- Users named in the source architecture: Mortuary officer; authorized release approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Mortuary register | `/workforce/mortuary/mortuary-register` | Decedent ID, received time, storage, identification and release status | Open custody record |
| Mortuary intake | `/workforce/mortuary/mortuary-intake` | Identity evidence, originating unit, authorizing document, belongings and receiving staff | Record intake |
| Storage and custody transfer | `/workforce/mortuary/storage-and-custody-transfer` | Current and destination storage, seals, actors, time and condition | Record custody transfer |
| Decedent release review | `/workforce/mortuary/decedent-release-review` | Authority, recipient evidence, required documents, dual checks and approvals | Authorize release |
| Decedent handover record | `/workforce/mortuary/decedent-handover-record` | Recipient verification, authorization, belongings, witnesses and handover time | Confirm release |

## Main workflows

- Life cycle: received → identified → stored → release-authorized → released; chain of custody and dual checks.
- Receive, establish identity, store, authorize and release with documented chain of custody.
- Identification of the deceased before intake is a fixed check.
- Chain of custody is kept for every move.
- Printed output owned here: custody/release record.

## Settings

Made from the settings register on 23 December 2026 (5 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `cold_places` | Cold places in the mortuary (an intake is refused when all are taken) | `6` | Yes |
| `daily_storage_fee` | Daily storage fee (hospital currency), stamped on a release | `5000` | Yes |
| `identity_max_age_seconds` | Seconds an identity check stays valid for a release step | `15` | Yes |
| `m27.evidence.issuers` | Authorities accepted as issuers of mortuary death, identity, custody and release evidence | `[]` | Yes |
| `m27.evidence.maxValidityDays` | Longest validity of issued mortuary death, identity, custody and release evidence (days) | none (entered by the hospital) | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| Number of approvals before a body is released | `workflowRules.mortuary.release_approvals` | 1 (0, 1 or 2) | hardcoded | Up to five people today. |
| A witness at handover of the body | `workflowRules.mortuary.handover_witness_required` | On | hardcoded | Legal and dignity. |
| The intake receiver must be on a roster shift | `workflowRules.mortuary.receiver_must_be_on_shift` | Off | hardcoded | Same reason as the nursing shift rule. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: operations-core. Contract: 3 files, 23 operations, 23 with a described answer.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/mortuary.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Release can need up to five people today (see Settings).

## Open decisions for the owner

- Death certificate templates: use the Forms and documents template governance (recommended) or the separate mortuary template store on the branch?

## Traceability

| Item | Values |
|---|---|
| Module ID | M27 |
| File stem | mortuary |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m27-mortuary-registers-v1.yaml`, `medicuria-m27-mortuary-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json` |
| Screens | M27-S01, M27-S02, M27-S03, M27-S04, M27-S05 |
| Requirement IDs (`registers/acceptance/specifications/mortuary.json`) | M27-SPEC-LIFECYCLE, M27-UX-PERSONAS, M27-UX-WORKFLOW, M27-S01-FIELDS, M27-S01-ACTION, M27-S02-FIELDS, M27-S02-ACTION, M27-S03-FIELDS, M27-S03-ACTION, M27-S04-FIELDS, M27-S04-ACTION, M27-S05-FIELDS, M27-S05-ACTION, M27-PRINT-P17, M27-UX01, M27-UX02, M27-UX03, M27-UX04, M27-UX05, M27-UX06, M27-UX07, M27-UX08, M27-UX09, M27-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P17 |
| Other acceptance items (`registers/acceptance/modules/mortuary.json`) | M27-LIFECYCLE, M27-GATE-FUNCTIONAL, M27-GATE-API, M27-GATE-DATABASE, M27-GATE-WEB, M27-GATE-NATIVE, M27-GATE-SECURITY, M27-GATE-RELIABILITY, M27-GATE-INTEGRATION, M27-GATE-REPORTS, M27-GATE-OPERATIONS, M27-GATE-CLINICAL |
