# Insurance and claims

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Insurers not connected. How the work goes, step by step: [workflow page](../../workflows/14-cashier-billing-and-insurance.md). All modules: [module table](README.md).

## Purpose

Checks insurance eligibility, requests prior authorisation, prepares and submits claims, and reconciles payer decisions.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Insurance officer, Finance manager.
- The department-head tick adds this module's approval powers for: Insurance officer.
- Users named in the source architecture: Claims officer; payer liaison.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Payer eligibility review | `/workforce/insurance/payer-eligibility-review` | Policy, beneficiary, coverage dates, source response and exclusions | Record eligibility decision |
| Payer authorization request | `/workforce/insurance/payer-authorization-request` | Services, clinical support, estimate, payer and requested dates | Submit authorization request |
| Authorization tracking | `/workforce/insurance/authorization-tracking` | Requests, response deadlines, approvals, denials and limits | Open authorization |
| Claim preparation | `/workforce/insurance/claim-preparation` | Encounter, codes, itemized charges, evidence and authorization references | Validate claim |
| Claim submission and adjudication | `/workforce/insurance/claim-submission-and-adjudication` | Submitted version, payer responses, remittance, denials and status | Record adjudication |
| Claim appeal and settlement | `/workforce/insurance/claim-appeal-and-settlement` | Denied items, grounds, supporting evidence, approved amounts and payments | Submit appeal or reconciliation |
| Insurance payers and plans | `/workforce/insurance/payers-and-plans` | payers, plans, coverage rules, status | Add a payer |

## Main workflows

- Life cycle: eligibility checked → authorized/denied → submitted → adjudicated → settled/appealed; claim version retained.
- Verify eligibility, seek authorization, assemble claim, submit and reconcile adjudication; denied and appealed cases retain versions.
- Claim versions are kept through denial and appeal.

## Settings

Made from the settings register on 23 December 2026 (3 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m20.payerRules` | Payer rules | none (entered by the hospital) | Yes |
| `m20_register_single_person_allowed` | Let one person take the second-person steps of the drawn insurance registers | Off | Yes |
| `payer_chase_days` | Chase a payer after (days) | `30` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A claim validated by a second person | `workflowRules.insurance.claim_validation_second_person` | Off | hardcoded | Small billing offices. |
| Prior authorisation, adjudication and appeal decided by a second person | `workflowRules.insurance.decision_second_person` | Off | hardcoded | Small billing offices. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: insurance-core. Contract: 2 files, 47 operations, 7 with a described answer.
- Acceptance: 0 of 47 items in `registers/acceptance/modules/insurance-and-claims.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

- Payer set-up and the claims route are missing (Issue #71 inputs).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M20 |
| File stem | insurance-and-claims |
| Issue #71 gate | `MEDICURIA_M20_ENABLED` and `MEDICURIA_M20_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-insurance-registers-v1.yaml`, `medicuria-m20-insurance-v1.json` |
| Screens | M20-S01, M20-S02, M20-S03, M20-S04, M20-S05, M20-S06, M20-S07 |
| Requirement IDs (`registers/acceptance/specifications/insurance-and-claims.json`) | M20-SPEC-LIFECYCLE, M20-UX-PERSONAS, M20-UX-WORKFLOW, M20-S01-FIELDS, M20-S01-ACTION, M20-S02-FIELDS, M20-S02-ACTION, M20-S03-FIELDS, M20-S03-ACTION, M20-S04-FIELDS, M20-S04-ACTION, M20-S05-FIELDS, M20-S05-ACTION, M20-S06-FIELDS, M20-S06-ACTION, M20-S07-FIELDS, M20-S07-ACTION, M20-FLOW-W07, M20-UX01, M20-UX02, M20-UX03, M20-UX04, M20-UX05, M20-UX06, M20-UX07, M20-UX08, M20-UX09, M20-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/insurance-and-claims.json`) | M20-LIFECYCLE, M20-GATE-FUNCTIONAL, M20-GATE-API, M20-GATE-DATABASE, M20-GATE-WEB, M20-GATE-NATIVE, M20-GATE-SECURITY, M20-GATE-RELIABILITY, M20-GATE-INTEGRATION, M20-GATE-REPORTS, M20-GATE-OPERATIONS, M20-GATE-CLINICAL |
