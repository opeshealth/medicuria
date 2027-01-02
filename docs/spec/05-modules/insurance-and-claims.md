# Insurance and claims

**Stage: 1 Written.** The insurance officer checks the cover, asks for permission, prepares, sends and follows a claim, and records the insurer's answer and payment; the exchange with the insurer itself is on paper.
**Next step to the following stage:** join the insurance desk to the bill, so that a payment recorded there settles the insurer's share; today only the Claims page does it.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Until then billing enters the insurer's share on the invoice.

Step by step: [workflow page](../../workflows/14-cashier-billing-and-insurance.md). All modules: [module table](README.md).

## Done when

- [ ] The insurance officer adds an insurer with its terms, and another person puts it in use.
- [ ] The officer records a patient's cover, and the cashier sees it and collects only the patient's part.
- [ ] A claim is prepared from a real bill, checked by another person, sent, and its answer recorded, from start to end.
- [ ] The money the insurer paid settles its share on the invoice; a refused part goes back to the patient's bill.
- [ ] The claim form and the permission request are printed, and the insurer accepts them.
- [ ] The officer who asked for a permission is refused when they try to record the insurer's answer to it.
- [ ] The insurance pages and papers are right in French.

## What it is for

Checks insurance cover, asks for prior authorisation, prepares and submits claims, and reconciles what the insurer pays.

## Who uses it

- Insurance officers and the finance manager. The medical director and records office read.
- Jobs with its pages in their menu: Finance manager, IT administrator, Insurance officer, Medical director, Medical records officer, Statistician.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- There are two sets of pages. The **insurance desk** (`/workforce/insurance/desk/...`, in the officer's menu) is a register of what was asked, sent and answered. The **working pages** (Cover & permission, Claims, Insurers & rules) hold the coded claim, which follows the bill.
- An insurer is added with its terms. Another person puts it in use. An insurer needs its codes and one `CURRENCY` code before it can be used for a permission request.
- The officer checks the patient's cover and asks for authorisation when the plan needs it. The approved limit is written once, with the payer's answer. Who records that answer is a setting (`insurer_answer_recorder`).
- A claim is built from the charges on the bill, never from typed amounts. If the bill changes, the claim is prepared again before it is sent. The same bill is not claimed twice unless the reason is written.
- When billing does not answer while a claim is sent, the insurer's share waits and is tried again.
- A claim with a date of service is judged on that day: the insurer's agreement and the cover must have held then, even when they have ended since. Without the date they must hold today.
- The insurer's answer is recorded: paid, part paid or refused. Paid in full is the whole claim, or the insurer's whole part when the patient pays a percentage. An answer recorded wrongly is refused with a reason before it is confirmed, by the person who confirms or the one who recorded it; it is kept, and the correct one is recorded (V1320). A refused claim can be corrected or appealed. Every version is kept.
- A settlement on the Claims page is booked on the bill. An amount paid that is recorded on the insurance desk is not: billing settles the share on the invoice.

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

From the settings register.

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
| `reception_records_cover` | Reception records the patient's insurance cover (its own right `m20:cover_record_desk`; the database refuses a desk cover while it is off, V1303) | off | on a page |
| `insurer_answer_recorder` | Who records the insurer's answer to a request: finance manager, insurance officer or either | `FINANCE_MANAGER` | on a page |
| `payer_chase_days` | Chase a payer after (days) | `30` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: insurance-core. Contracts: 2 files.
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
- Cover recorded at the registration desk (`reception_records_cover`) is written; its tests with a real database pass (2 January 2027); not yet seen on the demo.
- A payment recorded on the insurance desk is posted to billing on the bill of the visit, once, by the same route as the Claims page (V1321). Written on 2 January 2027, not yet run with a real database. Payments written down before were never posted: the record says so, and the billing office settles them on the invoice.
- Refusing a recorded answer, and claims after the end of a cover or an agreement, are written (2 January 2027); their tests with a real database have not run yet.
- The bill of a patient asks for the claims of that patient only (`GET claims?patientRef=`), not the last 100 of the hospital. Written 2 January 2027, not compiled, not run with a database.
- The check of a claim on the Claims page compares the amount and quantity with the agreements named on it: `claim_over_agreement` (`WARN` as shipped, `REFUSE`, `OFF`). Written, not yet run with a real database. Other claims under the same agreement are not added up, and the claims of the insurance desk are not compared.
- The main contract does not describe the answers of its operations.
- The insurer and claim pages have five settings of their own, all on as shipped (V1301, stamped on the row): `insurer_setup_second_person`, `insurer_agreement_second_person`, `claim_check_second_person`, `claim_payment_answer_second_person` and `claim_write_off_second_person`. Switching one off takes a reason and a second person; one person doing both steps has its own audit line.
- The write-off of an appeal asks for a second person unless `m20_register_single_person_allowed` is switched on. The approval of a claim asks for one only when `claim_second_person_required` is on.
- Automatic tests use fictional data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module code | M20 |
| Switch | Runs only with `MEDICURIA_M20_ENABLED=true` and `MEDICURIA_M20_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-insurance-registers-v1.yaml`, `medicuria-m20-insurance-v1.json` |
