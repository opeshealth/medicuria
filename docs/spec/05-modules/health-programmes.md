# Integrated health programmes

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md). An addition to the 40 modules, not one of them.

## What it is for

Links hospital care to the national health programmes (malaria, disease surveillance, health coverage (CSU) and health financing) so that data is entered once and reported to OHN.

## Who uses it

- The medical director, statistician, finance manager and hospital director. Doctors and specialist doctors read surveillance, coverage and the inbox and may signal a case.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The source is the OHN specification v2.0 of 3 December 2026, kept unchanged in `docs/authority/health-programmes/`. Medicuria builds the 58 hospital pages. The 61 network pages belong to OHN, another product.
- Programme pages reuse the laboratory, notes, pharmacy, billing and insurance. They never make a second record.
- A case signal is reviewed, notified and followed. The weekly report has a due day, and a week without cases needs a zero report (`programmes.surveillance_zero_report_required`, on).
- A message to OHN waits in a queue, is retried, and is put aside if it keeps failing. A receipt closes it.
- Follow-up of HIV and tuberculosis patients has its own two rights: `programmes:followup:read` and `programmes:followup:command`. No job holds them at the start. An administrator adds them to a job. A person without them is told which right is missing.
- A second person confirms drawn register steps unless `programmes.register_single_person_verify` is switched on.

State of the 24 workflows of the specification, as noted on 13 December in the same register. A page can work while its whole workflow is not built.

| Workflow | State |
|---|---|
| Routine malaria encounter to national report | not built |
| Amended lab result and corrected count | not built |
| Severe case and referral follow-up | not built |
| Prevention campaign and commodity flow | not built |
| Pregnancy and immunisation programme | not built |
| Efficacy, resistance and programme budgeting | OHN side only |
| CSU beneficiary enrolment and eligibility | not built |
| Covered/partial service and shared cap | not built |
| Contributions, renewal and subsidy | not built |
| Complaint and appeal | not built |
| National equity and service coverage | not built |
| Hospital invoice, payer claim and remittance | not built |
| Refund, reversal and recovery | not built |
| Fund revenue, appropriation and grant restrictions | OHN side only |
| Provider contracting, capitation and purchasing | OHN side only |
| Facility close and national health accounts | not built |
| Immediate notifiable event | not built |
| Outbreak incident and response | not built |
| Community and One Health signals/contact follow-up | not built |
| Weekly/periodic zero, missing and revised reports | not built |
| Facility onboarding and policy distribution | facility side built |
| Durable delivery, retry and reconciliation | facility side built |
| Identity and authority cutover | facility side built |
| Privacy request and incident handling | facility side partly built |

- Malaria tests, treatment and admission use the hospital's own orders, prescriptions and admissions. The programme line keeps the reference. A person who may not order is told to ask the doctor.
- Nothing is sent outside the hospital. A typed report is "Ready to send"; it is "Sent" only when a person writes who sent it, when and how.

## Screens

The 58 hospital pages, from `registers/health-programmes.json`.

### Malaria (14)

| Page | Address | Kind |
|---|---|---|
| Malaria ward and facility overview | `/workforce/programmes/malaria/dashboard` | new page |
| Fever screening and risk assessment | `/workforce/programmes/malaria/screening` | extends an existing screen |
| Malaria test ordering | `/workforce/programmes/malaria/orders` | reuses an existing screen |
| Malaria laboratory verification | `/workforce/programmes/malaria/results` | reuses an existing screen |
| Malaria case/episode register | `/workforce/programmes/malaria/cases` | new page |
| Malaria case classification and correction | `/workforce/programmes/malaria/case-review` | new page |
| Treatment and care plan | `/workforce/programmes/malaria/care` | reuses an existing screen |
| Severe case admission and transfer | `/workforce/programmes/malaria/admission` | reuses an existing screen |
| Outcome and follow-up | `/workforce/programmes/malaria/outcomes` | extends an existing screen |
| Malaria in pregnancy and prevention | `/workforce/programmes/malaria/maternal` | extends an existing screen |
| Malaria vaccine services | `/workforce/programmes/malaria/vaccination` | new page |
| Facility/community intervention delivery | `/workforce/programmes/malaria/campaigns` | new page |
| RDT, antimalarial and prevention commodity status | `/workforce/programmes/malaria/stock` | reuses an existing screen |
| Facility malaria report and correction | `/workforce/programmes/malaria/report` | new page |

### Disease surveillance (11)

| Page | Address | Kind |
|---|---|---|
| Facility disease surveillance dashboard | `/workforce/programmes/surveillance/dashboard` | new page |
| Automatic and manual case signal inbox | `/workforce/programmes/surveillance/signals` | new page |
| Notifiable case notification | `/workforce/programmes/surveillance/notification` | new page |
| Facility case list and correction | `/workforce/programmes/surveillance/line-list` | new page |
| Laboratory notifiable result review | `/workforce/programmes/surveillance/lab-alerts` | extends an existing screen |
| Community and event-based surveillance | `/workforce/programmes/surveillance/community` | new page |
| Facility investigation and case assignment | `/workforce/programmes/surveillance/investigation` | new page |
| Contact tracing and exposure worklist | `/workforce/programmes/surveillance/contacts` | new page |
| Disease outcome, death and referral linkage | `/workforce/programmes/surveillance/outcomes` | extends an existing screen |
| Routine IDSR, zero and missing reporting | `/workforce/programmes/surveillance/zero-report` | new page |
| District feedback and corrective actions | `/workforce/programmes/surveillance/feedback` | new page |

### Health coverage (CSU) (12)

| Page | Address | Kind |
|---|---|---|
| Facility CSU and coverage dashboard | `/workforce/programmes/universal-health-coverage/dashboard` | extends an existing screen |
| Health ID and CSU lookup | `/workforce/programmes/universal-health-coverage/beneficiary-search` | extends an existing screen |
| Assisted enrolment and evidence | `/workforce/programmes/universal-health-coverage/enrolment` | new page |
| Service-date coverage check | `/workforce/programmes/universal-health-coverage/eligibility` | extends an existing screen |
| Benefit estimate and patient explanation | `/workforce/programmes/universal-health-coverage/benefits` | extends an existing screen |
| Pre-authorisation and entitlement reservation | `/workforce/programmes/universal-health-coverage/preauthorization` | extends an existing screen |
| Check-in coverage and exception workflow | `/workforce/programmes/universal-health-coverage/care-access` | extends an existing screen |
| Covered service consumption | `/workforce/programmes/universal-health-coverage/consumption` | new page |
| Social support, waiver and subsidy requests | `/workforce/programmes/universal-health-coverage/subsidy` | new page |
| Membership contribution and renewal | `/workforce/programmes/universal-health-coverage/contributions` | new page |
| Patient coverage complaint or appeal | `/workforce/programmes/universal-health-coverage/grievances` | new page |
| Facility CSU utilisation and access report | `/workforce/programmes/universal-health-coverage/reports` | new page |

### Health financing (13)

| Page | Address | Kind |
|---|---|---|
| Hospital payer and revenue dashboard | `/workforce/programmes/health-financing/dashboard` | extends an existing screen |
| Clinical service charge capture | `/workforce/programmes/health-financing/charge-capture` | reuses an existing screen |
| Estimate, coverage and split allocation | `/workforce/programmes/health-financing/cost-estimate` | reuses an existing screen |
| Invoice and corrected invoice | `/workforce/programmes/health-financing/invoice` | reuses an existing screen |
| Co-payment, receipts and mobile money | `/workforce/programmes/health-financing/cashier` | reuses an existing screen |
| Claim workbench and validation | `/workforce/programmes/health-financing/claims` | reuses an existing screen |
| Claim status, denial and correction | `/workforce/programmes/health-financing/claim-detail` | reuses an existing screen |
| Payer receivables and ageing | `/workforce/programmes/health-financing/receivables` | extends an existing screen |
| Remittance matching and payment allocation | `/workforce/programmes/health-financing/remittance` | extends an existing screen |
| Credit notes, refunds and recoveries | `/workforce/programmes/health-financing/refunds` | reuses an existing screen |
| Hospital cost centres and service costing | `/workforce/programmes/health-financing/cost-centres` | new page |
| Cash session and financial close | `/workforce/programmes/health-financing/cash-close` | extends an existing screen |
| Facility financing and expenditure reporting | `/workforce/programmes/health-financing/report` | new page |

### Shared programme pages (8)

| Page | Address | Kind |
|---|---|---|
| OHN connection and facility registration | `/workforce/programmes/exchange/connection` | new page |
| Data sharing policy and consent status | `/workforce/programmes/exchange/policy` | new page |
| Terminology, facility and DHIS2 mappings | `/workforce/programmes/exchange/mapping` | new page |
| Outbound message queue and receipts | `/workforce/programmes/exchange/outbox` | new page |
| Exchange errors, quarantine and redrive | `/workforce/programmes/exchange/exceptions` | new page |
| OHN feedback, decisions and policy updates | `/workforce/programmes/exchange/inbox` | new page |
| Exchange reconciliation and reporting ownership | `/workforce/programmes/exchange/reconciliation` | new page |
| Local patient linkage and merge review | `/workforce/programmes/exchange/identity` | new page |

## Settings

26 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `programmes.ageing_bucket_days` | Days in each payer ageing band, kept until the ages of debts are changed in billing (`statistics_ageing_days`) | `30` | on a page |
| `programmes.certificate_notify` | Send a message to the people who set up the OHN connection when its certificate is about to expire (0 off, 1 on) | `1` | on a page |
| `programmes.certificate_warning_days` | Days before the client certificate expires when the warning starts | `30` | on a page |
| `programmes.circuit_failures` | Failures in a row before sending pauses | `5` | on a page |
| `programmes.circuit_open_seconds` | Length of the pause, in seconds | `300` | on a page |
| `programmes.commodity_stale_minutes` | Minutes after which a commodity balance read from M13 or M22 is shown as stale | `15` | on a page |
| `programmes.estimate_scheme_share_percent` | Share of a covered service's approved tariff paid by the scheme in a benefit estimate, in percent | `80` | on a page |
| `programmes.feedback_interval_seconds` | Seconds between checks for OHN feedback | `300` | on a page |
| `programmes.health_id_link` | OHN Health ID search, link and request (0 off, 1 on) | `0` | on a page |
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
| `programmes.surveillance_weekly_report_day` | Day the weekly surveillance report is due (ISO day: 1 Monday to 7 Sunday) | `1` | on a page |
| `programmes.surveillance_weekly_threshold` | Cases of one condition in a week that raise an alert on the surveillance board | `5` | on a page |
| `programmes.surveillance_zero_report_required` | Require a zero report when a week has no case (0 off, 1 on) | `1` | on a page |
| `programmes.uhc_authority_adapter` | Enrolment authority decision lookup (0 off, 1 on) | `0` | on a page |
| `programmes.uhc_eligibility_adapter` | Payer eligibility check (0 off, 1 on) | `0` | on a page |
| `programmes.uhc_registry_adapter` | CSU national registry lookup (0 off, 1 on) | `0` | on a page |
| `programmes.uhc_tariff_adapter` | Payer package and tariff lookup (0 off, 1 on) | `0` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: programmes-core. Contract: 2 files, 138 operations.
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

- OHN is not connected. No real report and no real money leaves the hospital. The eight gates of the specification are open, which means not passed.
- There is no general vaccine register.
- Nothing here is approved for clinical, financial or legal use.

## Traceability

| Item | Values |
|---|---|
| Register | `registers/health-programmes.json`, specification OPES-MEDICURIA-OHN-NHP-003 v2.0 |
| Contracts | medicuria-ohn-exchange-v1.yaml, medicuria-programmes-v1.yaml |
| Pages | MAL-F-P01, MAL-F-P02, MAL-F-P03, MAL-F-P04, MAL-F-P05, MAL-F-P06, MAL-F-P07, MAL-F-P08, MAL-F-P09, MAL-F-P10, MAL-F-P11, MAL-F-P12, MAL-F-P13, MAL-F-P14, UHC-F-P01, UHC-F-P02, UHC-F-P03, UHC-F-P04, UHC-F-P05, UHC-F-P06, UHC-F-P07, UHC-F-P08, UHC-F-P09, UHC-F-P10, UHC-F-P11, UHC-F-P12, FIN-F-P01, FIN-F-P02, FIN-F-P03, FIN-F-P04, FIN-F-P05, FIN-F-P06, FIN-F-P07, FIN-F-P08, FIN-F-P09, FIN-F-P10, FIN-F-P11, FIN-F-P12, FIN-F-P13, SUR-F-P01, SUR-F-P02, SUR-F-P03, SUR-F-P04, SUR-F-P05, SUR-F-P06, SUR-F-P07, SUR-F-P08, SUR-F-P09, SUR-F-P10, SUR-F-P11, X-F-P01, X-F-P02, X-F-P03, X-F-P04, X-F-P05, X-F-P06, X-F-P07, X-F-P08 |
| Workflows | W-M01, W-M02, W-M03, W-M04, W-M05, W-M06, W-U01, W-U02, W-U03, W-U04, W-U05, W-F01, W-F02, W-F03, W-F04, W-F05, W-S01, W-S02, W-S03, W-S04, W-X01, W-X02, W-X03, W-X04 |
| Controls | C01, C02, C03, C04, C05, C06, C07, C08, C09, C10, C11, C12, C13, C14, C15, C16 |
| Gates (all open) | G1, G2, G3, G4, G5, G6, G7, G8 |
