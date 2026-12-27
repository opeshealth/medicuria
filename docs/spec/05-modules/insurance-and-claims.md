# Insurance and claims

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/14-cashier-billing-and-insurance.md). All modules: [module table](README.md).

## What it is for

Checks insurance cover, asks for prior authorisation, prepares and submits claims, and reconciles what the insurer pays.

## Who uses it

- Insurance officers and the finance manager. The medical director and records office read.
- Jobs with its pages in their menu: Finance manager, IT administrator, Insurance officer, Medical director, Medical records officer, Statistician.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Payers, plans and agreements are entered on the insurance desk.
- The officer checks the patient's cover and asks for authorisation when the plan needs it. The approved limit is written once, with the payer's answer.
- A claim is built from the invoice, checked and sent.
- When billing does not answer while a claim is sent, the insurer's share waits and is tried again.
- The insurer's answer is recorded: paid, part paid or refused. A refused claim can be corrected or appealed. Every version is kept.
- Payments are matched to claims.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Payer eligibility review | `/workforce/insurance/payer-eligibility-review` | Policy, beneficiary, coverage dates, source response and exclusions | Record eligibility decision |
| Payer authorization request | `/workforce/insurance/payer-authorization-request` | Services, clinical support, estimate, payer and requested dates | Submit authorization request |
| Authorization tracking | `/workforce/insurance/authorization-tracking` | Requests, response deadlines, approvals, denials and limits | Open authorization |
| Claim preparation | `/workforce/insurance/claim-preparation` | Encounter, codes, itemized charges, evidence and authorization references | Validate claim |
| Claim submission and adjudication | `/workforce/insurance/claim-submission-and-adjudication` | Submitted version, payer responses, remittance, denials and status | Record adjudication |
| Claim appeal and settlement | `/workforce/insurance/claim-appeal-and-settlement` | Denied items, grounds, supporting evidence, approved amounts and payments | Submit appeal or reconciliation |
| Insurance payers and plans | `/workforce/insurance/payers-and-plans` | payers, plans, coverage rules, status | Add a payer |

Other pages in the menus: Payers and plans, Eligibility, Authorisation requests, Authorisation tracking, Submission and answers, Appeals and settlement, Reports, Settings.

## Settings

4 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m20.payerRules` | Payer rules | none (the hospital enters it) | on a page |
| `m20_register_single_person_allowed` | Let one person take the second-person steps of the drawn insurance registers | off | on a page |
| `claim_check_second_person` | Another person checks a claim before it is sent | on | on a page |
| `insurer_setup_second_person` | Another person approves an insurer, its terms and its rules | on | on a page |
| `insurer_agreement_second_person` | Another person records the insurer’s agreement | on | on a page |
| `claim_payment_answer_second_person` | Another person confirms the insurer’s payment answer | on | on a page |
| `claim_write_off_second_person` | Another person decides that a refused claim is given up | on | on a page |
| `claim_second_person_required` | A second person approves claims | off | on a page |
| `payer_chase_days` | Chase a payer after (days) | `30` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: insurance-core. Contract: 2 files, 47 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (27, in the database of insurance-core, schema `medicuria_insurance`): every table.
- Sends: `claims.claim.submitted.v1` to programmes; settlements to M19; reminders to M37.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Invoices and the insurer's share come from billing (M19).
- Claims information goes to the health coverage pages of the [health programmes](health-programmes.md).

## Not built or not proven

- No insurer is connected. Claims, papers and answers are handled by hand.
- The insurer and claim pages have five settings of their own, all on as shipped (V1301, stamped on the row): `insurer_setup_second_person`, `insurer_agreement_second_person`, `claim_check_second_person`, `claim_payment_answer_second_person` and `claim_write_off_second_person`. Switching one off takes a reason and a second person; one person doing both steps has its own audit line.
- The write-off of an appeal asks for a second person unless `m20_register_single_person_allowed` is switched on. The approval of a claim asks for one only when `claim_second_person_required` is on.
- None of the 47 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
