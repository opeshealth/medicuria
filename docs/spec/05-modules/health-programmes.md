# Integrated health programmes

**Stage: 1 Written.** The statistician opens a case of a disease to report, a doctor or the laboratory can signal one, the medical director reviews it, and a person writes how the report left the hospital; nothing goes to the national network by itself.
**Next step to the following stage:** connect OHN with a trial connection and send one weekly report through it, with its receipt.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week. Until then a disease that must be reported at once is reported by telephone and on paper.

All modules: [module table](README.md). This is an addition to the 40 modules.

## What it is for

Links hospital care to the national health programmes (malaria, disease surveillance, health coverage (CSU) and health financing) so that data is entered once and reported to OHN.

## Who uses it

- The medical director, statistician, finance manager and hospital director. Doctors and specialist doctors read surveillance, coverage and the inbox and may signal a case.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The rules of the exchange come from the OHN specification of 3 December 2026 in `docs/spec/health-programmes/`. The network's own pages belong to OHN, another product.
- Programme pages reuse the laboratory, notes, pharmacy, billing and insurance. They never make a second record.
- A case signal is reviewed, notified and followed. The weekly report has a due day, and a week without cases needs a zero report (`programmes.surveillance_zero_report_required`, on).
- A message to OHN waits in a queue, is retried, and is put aside if it keeps failing. A receipt closes it.
- Follow-up of HIV and tuberculosis patients has its own two rights: `programmes:followup:read` and `programmes:followup:command`. No job holds them at the start. An administrator adds them to a job. A person without them is told which right is missing.
- A second person confirms drawn register steps unless `programmes.register_single_person_verify` is switched on.
- Malaria tests, treatment and admission use the hospital's own orders, prescriptions and admissions. The programme line keeps the reference. A person who may not order is told to ask the doctor.
- OHN is not connected, so nothing is sent outside the hospital by the program. A typed report is "Ready to send"; it is "Sent" only when a person writes who sent it, when and how.

## Screens

### Malaria

| Page | Address |
|---|---|
| Malaria ward and facility overview | `/workforce/programmes/malaria/dashboard` |
| Fever screening and risk assessment | `/workforce/programmes/malaria/screening` |
| Malaria test ordering | `/workforce/programmes/malaria/orders` |
| Malaria laboratory verification | `/workforce/programmes/malaria/results` |
| Malaria case/episode register | `/workforce/programmes/malaria/cases` |
| Malaria case classification and correction | `/workforce/programmes/malaria/case-review` |
| Treatment and care plan | `/workforce/programmes/malaria/care` |
| Severe case admission and transfer | `/workforce/programmes/malaria/admission` |
| Outcome and follow-up | `/workforce/programmes/malaria/outcomes` |
| Malaria in pregnancy and prevention | `/workforce/programmes/malaria/maternal` |
| Malaria vaccine services | `/workforce/programmes/malaria/vaccination` |
| Facility/community intervention delivery | `/workforce/programmes/malaria/campaigns` |
| RDT, antimalarial and prevention commodity status | `/workforce/programmes/malaria/stock` |
| Facility malaria report and correction | `/workforce/programmes/malaria/report` |

### Disease surveillance

| Page | Address |
|---|---|
| Facility disease surveillance dashboard | `/workforce/programmes/surveillance/dashboard` |
| Automatic and manual case signal inbox | `/workforce/programmes/surveillance/signals` |
| Notifiable case notification | `/workforce/programmes/surveillance/notification` |
| Facility case list and correction | `/workforce/programmes/surveillance/line-list` |
| Laboratory notifiable result review | `/workforce/programmes/surveillance/lab-alerts` |
| Community and event-based surveillance | `/workforce/programmes/surveillance/community` |
| Facility investigation and case assignment | `/workforce/programmes/surveillance/investigation` |
| Contact tracing and exposure worklist | `/workforce/programmes/surveillance/contacts` |
| Disease outcome, death and referral linkage | `/workforce/programmes/surveillance/outcomes` |
| Routine IDSR, zero and missing reporting | `/workforce/programmes/surveillance/zero-report` |
| District feedback and corrective actions | `/workforce/programmes/surveillance/feedback` |

### Health coverage (CSU)

| Page | Address |
|---|---|
| Facility CSU and coverage dashboard | `/workforce/programmes/universal-health-coverage/dashboard` |
| Health ID and CSU lookup | `/workforce/programmes/universal-health-coverage/beneficiary-search` |
| Assisted enrolment and evidence | `/workforce/programmes/universal-health-coverage/enrolment` |
| Service-date coverage check | `/workforce/programmes/universal-health-coverage/eligibility` |
| Benefit estimate and patient explanation | `/workforce/programmes/universal-health-coverage/benefits` |
| Pre-authorisation and entitlement reservation | `/workforce/programmes/universal-health-coverage/preauthorization` |
| Check-in coverage and exception workflow | `/workforce/programmes/universal-health-coverage/care-access` |
| Covered service consumption | `/workforce/programmes/universal-health-coverage/consumption` |
| Social support, waiver and subsidy requests | `/workforce/programmes/universal-health-coverage/subsidy` |
| Membership contribution and renewal | `/workforce/programmes/universal-health-coverage/contributions` |
| Patient coverage complaint or appeal | `/workforce/programmes/universal-health-coverage/grievances` |
| Facility CSU utilisation and access report | `/workforce/programmes/universal-health-coverage/reports` |

### Health financing

| Page | Address |
|---|---|
| Hospital payer and revenue dashboard | `/workforce/programmes/health-financing/dashboard` |
| Clinical service charge capture | `/workforce/programmes/health-financing/charge-capture` |
| Estimate, coverage and split allocation | `/workforce/programmes/health-financing/cost-estimate` |
| Invoice and corrected invoice | `/workforce/programmes/health-financing/invoice` |
| Co-payment, receipts and mobile money | `/workforce/programmes/health-financing/cashier` |
| Claim workbench and validation | `/workforce/programmes/health-financing/claims` |
| Claim status, denial and correction | `/workforce/programmes/health-financing/claim-detail` |
| Payer receivables and ageing | `/workforce/programmes/health-financing/receivables` |
| Remittance matching and payment allocation | `/workforce/programmes/health-financing/remittance` |
| Credit notes, refunds and recoveries | `/workforce/programmes/health-financing/refunds` |
| Hospital cost centres and service costing | `/workforce/programmes/health-financing/cost-centres` |
| Cash session and financial close | `/workforce/programmes/health-financing/cash-close` |
| Facility financing and expenditure reporting | `/workforce/programmes/health-financing/report` |

### Shared programme pages

| Page | Address |
|---|---|
| OHN connection and facility registration | `/workforce/programmes/exchange/connection` |
| Data sharing policy and consent status | `/workforce/programmes/exchange/policy` |
| Terminology, facility and DHIS2 mappings | `/workforce/programmes/exchange/mapping` |
| Outbound message queue and receipts | `/workforce/programmes/exchange/outbox` |
| Exchange errors, quarantine and redrive | `/workforce/programmes/exchange/exceptions` |
| OHN feedback, decisions and policy updates | `/workforce/programmes/exchange/inbox` |
| Exchange reconciliation and reporting ownership | `/workforce/programmes/exchange/reconciliation` |
| Local patient linkage and merge review | `/workforce/programmes/exchange/identity` |

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `programmes.ageing_bucket_days` | Days in each payer ageing band, kept until the ages of debts are changed in billing (`statistics_ageing_days`) | `30` | on a page |
| `programmes.certificate_notify` | Send a message to the people who set up the OHN connection when its certificate is about to expire (0 off, 1 on) | `1` | on a page |
| `programmes.certificate_warning_days` | Days before the client certificate expires when the warning starts | `30` | on a page |
| `programmes.circuit_failures` | Failures in a row before sending pauses | `5` | on a page |
| `programmes.circuit_open_seconds` | Length of the pause, in seconds | `300` | on a page |
| `programmes.commodity_stale_minutes` | Minutes after which a commodity balance read from M13 or M22 is shown as stale | `15` | on a page |
| `programmes.decision_second_person_required` | A second person decides on code lists, diseases to report, indicators, outcomes, coverage requests and cost reports (1 yes, 0 no). Complaints have their own setting below | `1` | on a page |
| `programmes.estimate_scheme_share_percent` | Share of a covered service's approved tariff paid by the scheme in a benefit estimate, in percent | `80` | on a page |
| `programmes.feedback_interval_seconds` | Seconds between checks for OHN feedback | `300` | on a page |
| `programmes.grievance_second_person_required` | A complaint is reviewed by another person than the one who recorded it (1 = yes, 0 = no) | `1` | on a page |
| `programmes.health_id_link` | OHN Health ID search, link and request (0 off, 1 on) | `0` | on a page |
| `programmes.reception_reads_health_id` | Reception sees the patient's Health ID (0 off, 1 on) | `1` | on a page |
| `programmes.max_attempts` | Attempts before a message is quarantined | `12` | on a page |
| `programmes.max_redrives` | Approved resends of one quarantined message | `3` | on a page |
| `programmes.receipt_overdue_minutes` | Minutes before a message without receipt is raised | `60` | on a page |
| `programmes.reconcile_interval_hours` | Hours between automatic reconciliations | `24` | on a page |
| `programmes.register_single_person_verify` | Let the author also take a programme register step drawn for a second person (0 off, 1 on) | `0` | on a page |
| `programmes.money_second_person_required` | A second person decides on payment differences, the monthly close and payer prices (1 yes, 0 no); switching it off needs a reason and a second person | `1` | on a page |
| `programmes.request_timeout_ms` | Time limit for one OHN request, in milliseconds | `10000` | on a page |
| `programmes.require_client_certificate` | Require a client certificate before a real-data OHN connection is approved (0 off, 1 on) | `1` | on a page |
| `programmes.retry_base_seconds` | First wait after a failed send, in seconds | `30` | on a page |
| `programmes.retry_max_seconds` | Longest wait between two attempts, in seconds | `3600` | on a page |
| `programmes.send_interval_seconds` | Seconds between automatic send passes | `30` | on a page |
| `programmes.sharing_second_person_required` | A second person decides what leaves the hospital (1 = yes, 0 = no) | `1` | on a page |
| `programmes.surveillance_weekly_report_day` | Day the weekly surveillance report is due (ISO day: 1 Monday to 7 Sunday) | `1` | on a page |
| `programmes.surveillance_weekly_threshold` | Cases of one condition in a week that raise an alert on the surveillance board | `5` | on a page |
| `programmes.surveillance_zero_report_required` | Require a zero report when a week has no case (0 off, 1 on) | `1` | on a page |
| `programmes.uhc_authority_adapter` | Enrolment authority decision lookup (0 off, 1 on) | `0` | on a page |
| `programmes.uhc_eligibility_adapter` | Payer eligibility check (0 off, 1 on) | `0` | on a page |
| `programmes.uhc_registry_adapter` | CSU national registry lookup (0 off, 1 on) | `0` | on a page |
| `programmes.uhc_tariff_adapter` | Payer package and tariff lookup (0 off, 1 on) | `0` | on a page |
| `programmes.secondJobs` | Jobs that may be the second person for what leaves the hospital | `BY_RIGHT` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: programmes-core.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (87, in the database of programmes-core, schema `medicuria_programmes`): every table.
- Sends: signed messages for OHN, waiting until OHN is connected; certificate alerts to M37.
- Receives: laboratory results from M11; patient merges from M01; claims from M20.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Laboratory evidence and patient merges come from clinical-core. Claims information comes from insurance (M20). Stock figures come from pharmacy (M13) and stores (M22).
- Child vaccines are kept with the birth record in nursing care (M10).
- The Health ID link (`programmes.health_id_link`) is off.

## Not built or not proven

- OHN is not connected. The sending side was tested only against a partner made by the tests.
- Checks with the payer, the national register and the enrolment authority are off. Use of covered services cannot be recorded with OHN.
- The list of diseases to report arrives as drafts. Each line counts only after a person approved it.
- There is no general vaccine register.
- Nothing here is approved for clinical, financial or legal use.

## Done when

- [ ] The medical director approves the list of diseases to report.
- [ ] A doctor signals a case. The statistician finds it in the inbox and opens the case once, and the medical director reviews it.
- [ ] A positive malaria test of the laboratory is found on the malaria pages without being typed again.
- [ ] The weekly report is made for a week with cases and for a week without, and the number of cases agrees with the laboratory register.
- [ ] The report is printed, handed to the district, and marked "Sent" with the person, the day and the way.
- [ ] A person without the right for HIV and tuberculosis follow-up is refused and told which right is missing.
- [ ] A cashier who opens the address of a surveillance page is refused.
- [ ] The pages are read in French, and a case is signalled at phone width.

## For developers

| Item | Values |
|---|---|
| Page list | `registers/health-programmes.json` |
| Contracts (`contracts/openapi/`) | `medicuria-ohn-exchange-v1.yaml`, `medicuria-programmes-v1.yaml` |
