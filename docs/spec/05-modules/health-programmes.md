# Integrated health programmes

**State:** Built; not accepted. Checked against the code on 23 December 2026. OHN not connected. All modules: [module table](README.md). An addition to the 40 modules, not one of them.

## Purpose

Links hospital care to national health programmes (malaria, health coverage (CSU), health financing, disease surveillance) so data is entered once and reported to OHN.

## Who uses it

- Jobs (approved job-roles mapping): Finance manager, Hospital director, Medical director, Statistician.
- Clinicians and laboratory staff feed the programmes through their normal screens.

## Pages

From `registers/health-programmes.json` (58 facility pages).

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

## Main workflows

- Specification: OHN integrated health programmes v2.0 (3 December 2026), kept unchanged in `docs/authority/health-programmes/`.
- Medicuria builds the 58 facility pages and its side of the exchange. The 61 network pages belong to OHN, a separate product.
- Programme pages reuse existing owners (laboratory, notes, pharmacy, billing, insurance); they never create second records.
- Build order: code map and exchange, then malaria and surveillance, then CSU, then finance.
- Gates G1 to G8 are open: real reporting and real money stay off.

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

## Settings

Made from the settings register on 23 December 2026 (23 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `programmes.ageing_bucket_days` | Days in each payer ageing band (four bands; the last is open) | `30` | Yes |
| `programmes.circuit_failures` | Failures in a row before sending pauses | `5` | Yes |
| `programmes.circuit_open_seconds` | Length of the pause, in seconds | `300` | Yes |
| `programmes.commodity_stale_minutes` | Minutes after which a commodity balance read from M13 or M22 is shown as stale | `15` | Yes |
| `programmes.estimate_scheme_share_percent` | Share of a covered service's approved tariff paid by the scheme in a benefit estimate, in percent | `80` | Yes |
| `programmes.feedback_interval_seconds` | Seconds between checks for OHN feedback | `300` | Yes |
| `programmes.health_id_link` | OHN Health ID search, link and request (0 off, 1 on) | `0` | Yes |
| `programmes.max_attempts` | Attempts before a message is quarantined | `12` | Yes |
| `programmes.max_redrives` | Approved resends of one quarantined message | `3` | Yes |
| `programmes.receipt_overdue_minutes` | Minutes before a message without receipt is raised | `60` | Yes |
| `programmes.reconcile_interval_hours` | Hours between automatic reconciliations | `24` | Yes |
| `programmes.register_single_person_verify` | Let the author also take a programme register step drawn for a second person (0 off, 1 on) | `0` | Yes |
| `programmes.request_timeout_ms` | Time limit for one OHN request, in milliseconds | `10000` | Yes |
| `programmes.retry_base_seconds` | First wait after a failed send, in seconds | `30` | Yes |
| `programmes.retry_max_seconds` | Longest wait between two attempts, in seconds | `3600` | Yes |
| `programmes.send_interval_seconds` | Seconds between automatic send passes | `30` | Yes |
| `programmes.surveillance_weekly_report_day` | Day the weekly surveillance report is due (ISO day: 1 Monday to 7 Sunday) | `1` | Yes |
| `programmes.surveillance_weekly_threshold` | Cases of one condition in a week that raise an alert on the surveillance board | `5` | Yes |
| `programmes.surveillance_zero_report_required` | Require a zero report when a week has no case (0 off, 1 on) | `1` | Yes |
| `programmes.uhc_authority_adapter` | Enrolment authority decision lookup (0 off, 1 on) | `0` | Yes |
| `programmes.uhc_eligibility_adapter` | Payer eligibility check (0 off, 1 on) | `0` | Yes |
| `programmes.uhc_registry_adapter` | CSU national registry lookup (0 off, 1 on) | `0` | Yes |
| `programmes.uhc_tariff_adapter` | Payer package and tariff lookup (0 off, 1 on) | `0` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A surveillance report prepared and validated by different people | `workflowRules.programmes.surveillance_submission_second_person` | On | hardcoded | Official ministry reporting. |
| A health-coverage (CSU) decision by a second person | `workflowRules.programmes.uhc_coverage_second_person` | On | hardcoded | Payer rules, money. |
| A reporting period closed by a second person | `workflowRules.programmes.period_close_second_person` | On | hardcoded | Official reporting. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Current state

- Service: programmes-core. Contract: 2 files, 138 operations, 137 with a described answer.
- Nothing here is approved for clinical, financial or legal use.

## Known gaps (noted on 13 December, not all checked again)

- 17 of 24 programme workflows are not built; 3 are built on the facility side, 1 partly.
- Child vaccines are recorded with the birth record (nursing care module). There is no general immunisation register.

## Open decisions for the owner

- Pushing, merging or deploying the OHN receiving side was not discussed; ask before doing it.

## Traceability

| Item | Values |
|---|---|
| Register | `registers/health-programmes.json`, specification OPES-MEDICURIA-OHN-NHP-003 v2.0 |
| Contracts | medicuria-ohn-exchange-v1.yaml, medicuria-programmes-v1.yaml |
| Pages | MAL-F-P01, MAL-F-P02, MAL-F-P03, MAL-F-P04, MAL-F-P05, MAL-F-P06, MAL-F-P07, MAL-F-P08, MAL-F-P09, MAL-F-P10, MAL-F-P11, MAL-F-P12, MAL-F-P13, MAL-F-P14, UHC-F-P01, UHC-F-P02, UHC-F-P03, UHC-F-P04, UHC-F-P05, UHC-F-P06, UHC-F-P07, UHC-F-P08, UHC-F-P09, UHC-F-P10, UHC-F-P11, UHC-F-P12, FIN-F-P01, FIN-F-P02, FIN-F-P03, FIN-F-P04, FIN-F-P05, FIN-F-P06, FIN-F-P07, FIN-F-P08, FIN-F-P09, FIN-F-P10, FIN-F-P11, FIN-F-P12, FIN-F-P13, SUR-F-P01, SUR-F-P02, SUR-F-P03, SUR-F-P04, SUR-F-P05, SUR-F-P06, SUR-F-P07, SUR-F-P08, SUR-F-P09, SUR-F-P10, SUR-F-P11, X-F-P01, X-F-P02, X-F-P03, X-F-P04, X-F-P05, X-F-P06, X-F-P07, X-F-P08 |
| Workflows | W-M01, W-M02, W-M03, W-M04, W-M05, W-M06, W-U01, W-U02, W-U03, W-U04, W-U05, W-F01, W-F02, W-F03, W-F04, W-F05, W-S01, W-S02, W-S03, W-S04, W-X01, W-X02, W-X03, W-X04 |
| Controls | C01, C02, C03, C04, C05, C06, C07, C08, C09, C10, C11, C12, C13, C14, C15, C16 |
| Gates (all open) | G1, G2, G3, G4, G5, G6, G7, G8 |

## Doctor access to health programmes (owner decision, 18 December 2026)

The owner decided that the Doctor and Specialist doctor jobs open the health programmes as drawing 19's clinician (role profile R52) does.
- Grant: the persona `programmesclinician` (`deploy/synthetic/init/personas.catalog`: `programmes:surveillance:read`, `programmes:surveillance:signal`, `programmes:coverage:read`, `programmes:inbox:read`) is a member of `jobdoctor` and `jobspecialistdoctor` in `job-accounts.catalog`. The programmes service still authorises every read and write by these permissions, with row-level security and facility isolation unchanged.
- Menu: `role-nav.json` maps `programmesclinician` to R52, so `tools/build_job_menus.mjs` adds the Malaria care, Prevention and vaccination and Commodities and reports groups to those jobs' menus.
- Drawn role: `lib/programmes/drawn/routes.ts` shows the JOB-DOCTOR and JOB-SPECIALISTDOCTOR profiles the clinician's pages.
- Test: `tests/programmes_doctor_access.test.mjs` proves both jobs are allowed in and a job without the grant (Cashier) is still refused.
- The HIV and tuberculosis follow-up (V107) is NOT part of this grant: no job held an HIV register before 23 December 2026, so no doctor sees it by default. `programmes:followup:read` and `programmes:followup:command` belong to the account `followupcare`, in no job. An administrator adds them to a job on the role profiles page; the right then reaches the programmes service (`services/identity/db/job_roles_reserved_rights_v1.sql`). Whoever lacks it reads on the page which right is missing.
- An existing demo stack picks the grant up after `init/refresh-personas.sh` and the job-account refresh. On live, a hospital gives the same access by assigning the grant to the job.
