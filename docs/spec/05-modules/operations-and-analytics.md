# Operations and analytics

**Stage: 2 Built.** The statistician reads the figures of each department, prepares the monthly report and sends it for approval; the hospital director signs it; the statistician prints it and records how it was sent.
**Next step to the following stage:** put the official monthly form of the ministry in force on **Report forms**, then make one month's report on the demo from the draft to the signature.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** after the first week.

All modules: [module table](README.md).

## What it is for

Produces hospital statistics, monthly activity reports for the ministry and management dashboards, and shows how fresh the data is.

## Who uses it

- The hospital director, medical director, statistician and finance manager. Department heads see their own figures.
- Jobs with its pages in their menu: Billing officer, Doctor, Finance manager, Hospital director, Medical director, Statistician.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Services send their events to the report data at short intervals. Each figure shows its time.
- The director's pages show approvals, money, activity, staff, quality and complaints.
- The director's page opens only for the hospital director, the acting director and the deputy; the server sends any other job to its own home.
- The home and Approvals also count what waits outside the approvals inbox, each with the page where it is decided: changes of settings, choices of a head of department, staff changes proposed by HR, monthly reports, account entries, erasure requests, evidence exports, recovery plans, requests staff made about themselves, decisions of the stores and opening stock files. A read the job has no right for is left out; one that failed says so. Not counted yet, for want of a list to read: access reviews.
- An approval that moves money (refund, payroll, supplier's bill) is asked once in front before it is sent. The daily report can be printed for a past day. The paper of decisions holds the signed-in person's own decisions and is named "My decisions".
- An announcement goes to the staff as a message.
- **Who stands in for the director (written 2 January 2027, not yet checked).** One step on the page Delegation, and the same form in the control panel: the person, the days, the decisions and a reason. For exactly these days the person also takes these decisions in every service, beside their own job. Ending it ends it everywhere at once and closes the person's sign-ins. Nobody names themselves; two people never cover one decision on the same day.
  - *Where it is kept, and why.* One record in the identity database (`services/identity/db/director_stand_in_v1.sql`), because every service already takes its rights from there. With one record there are no copies in the services to keep in step: either the naming is saved or nothing is, and pressing again gives the same record. The rights are worked out from the record at each reading and never stored on the person: the picked decisions, cut to what the director's job holds that day.
  - *Why it is not a dated director's job.* A job always needs a second person to decide, gives every right of the director, and would also hand over what must stay: managing accounts and access, the settings, the director's own mark and naming the next stand-in.
  - *How fast.* An early end closes the sign-ins; a token that a service already holds runs out by itself within minutes. A first day that comes while the person is signed in reaches them at the next renewal of the sign-in.
  - *Earlier records.* Human Resources' own records and the periods of an acting director account (`gov_delegations`) keep working, stand in the same list and can be ended there. Only the director by office still names for an acting director account (the phone app does); that reaches this service alone.
  - *Settings* (all changed by the director or the administrator, with a reason): `m33.directorStandIn.namers` who may name (director and administrator), `m33.directorStandIn.maxDays` longest period (366 days), `m33.directorStandIn.decisions` what may be handed over (all nineteen decisions), `m33.directorStandIn.secondPerson` a second person confirms (off). Nobody gives themselves the naming.
- **All registers** leads the hospital director and the acting director to every register of the hospital, by department, with a search. It holds links only and no figure.
- The statistician prepares the monthly report. The hospital director signs it before it leaves; the preparer cannot sign, unless the hospital switches `stat_report_needs_second_person` off. A signed report is never changed: a correction makes a new revision.
- The hospital mortality report is in Print lists, group Hospital statistics: by period and department, in English and French, on paper and for Excel (written 2 January 2027, not yet checked).
- The draft layout of the monthly activity report is version 0.2; a report prepared on 0.1 is still drawn on 0.1. Its amounts are in the currency of the hospital's setting. Staff in post comes from Human Resources as a number only (right `m24:statistics_read`, written 2 January 2027, not yet run with a database); staff whose file is confidential are not in it.
- Medicuria has no direct link to DHIS2. The statistician takes the file, uploads it in DHIS2 and records the answer.
- Notifiable diseases are listed as drafts for the weekly report.
- An indicator of the analytics pages gives a number only after its definition and its source are approved.
- Exports are asked for, approved and recorded. Small numbers are hidden.
- A missing sex is counted as missing data, never as a third sex.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Hospital operations dashboard | `/workforce/analytics/hospital-operations-dashboard` | Service activity, capacity, finance summaries, definitions and freshness | Open operational worklist |
| Clinical service analytics | `/workforce/analytics/clinical-service-analytics` | Aggregated measures, filters, denominators, exclusions and reporting period | Inspect measure breakdown |
| Financial analytics | `/workforce/analytics/financial-analytics` | Revenue, receivables, payments, reconciliation and currency | Inspect financial breakdown |
| Report catalogue and execution | `/workforce/analytics/report-catalogue-and-execution` | Report definitions, allowed scope, parameters and refresh schedule | Run authorized report |
| Report export and history | `/workforce/analytics/report-export-and-history` | Requested scope, format, approval, expiry and completed exports | Download authorized export |
| Statistician dashboard | `/workforce/statistics/dashboard` | due reports, figures needing attention, reporting areas | Open report |
| Reporting areas | `/workforce/statistics/areas` | reporting area, period, figures, not captured | Open area |
| Data requiring attention | `/workforce/statistics/attention` | quality checks, paper register totals, correction requests | Raise correction |
| Prepare and submit reports | `/workforce/statistics/reports` | report type, period, content, approval, submission | Send for approval |
| Report archive | `/workforce/statistics/archive` | submitted reports, revisions, transmissions | Open report |
| Patient records behind a figure | `/workforce/statistics/patient-records` | figure, period, reason, patient records | Open records |
| Report forms | `/workforce/statistics/report-forms` | form versions, cells, DHIS2 mapping | Add form version |

Other pages in the menus: All registers, Approvals, Money, Hospital activity, Departments, Staff, Supplies, Quality and safety, Action follow-up, Announcements, Delegation, Reports, Hospital settings, Director’s account, Hospital operations, Clinical analytics, Indicators, Report schedules, Report catalogue, Report exports, Data needing attention.

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `export_ttl_hours` | Hours an approved export can be downloaded | `24` | on a page |
| `export_needs_second_person` | A data export is approved by another person than the one who asked for it (1 yes, 0 no) | `1` | on a page |
| `m28.feed.batchSize` | Events per request of the report feed | `200` | on a page |
| `m28.feed.maxPages` | Requests per pass of the report feed | `100` | on a page |
| `m28.feed.overlapMinutes` | Report data reread window (minutes) | `5` | on a page |
| `m28.feed.runIntervalSeconds` | Report data feed interval (seconds) | `30` | on a page |
| `m28.suppressionPolicies` | Small number suppression in reports | none (the hospital enters it) | on a page |
| `stat_annual_due_day` | Day of January the annual report is due (0 = the day of the monthly report) | `0` | on a page |
| `stat_approver_title` | Title of the person who signs statistical reports | empty | on a page |
| `stat_census_method` | How the inpatient census is counted (EXACT_TIME: each stay to the minute; MIDNIGHT: patients present at midnight) | `EXACT_TIME` | on a page |
| `stat_daily_due_hour` | Hour of the next day a daily statistical report is due | `9` | on a page |
| `stat_dhis2_dataset_rma` | DHIS2 data set identifier of the monthly activity report | empty | on a page |
| `stat_dhis2_dataset_annual` | DHIS2 data set identifier of the annual report | empty | on a page |
| `stat_dhis2_dataset_mape` | DHIS2 data set identifier of the weekly report (MAPE) | empty | on a page |
| `stat_dhis2_dataset_quarterly` | DHIS2 data set identifier of the quarterly report | empty | on a page |
| `stat_dhis2_org_unit` | DHIS2 organisation unit identifier of the facility | empty | on a page |
| `stat_district` | Health district | empty | on a page |
| `stat_facility_code` | Facility code on statistical reports | empty | on a page |
| `stat_facility_name_on_reports` | Facility name printed on statistical reports | empty | on a page |
| `stat_mape_due_weekday` | Weekday after the week ends a weekly statistical report is due (1 = Monday) | `1` | on a page |
| `stat_paper_register_wards` | Wards whose figures come from a paper register | `[]` | on a page |
| `stat_preparer_title` | Title of the person who prepares statistical reports | empty | on a page |
| `stat_quarterly_due_day` | Day of the following month a quarterly report is due (0 = the day of the monthly report) | `0` | on a page |
| `stat_region` | Region | empty | on a page |
| `stat_report_needs_second_person` | A statistical report is signed by another person than the one who prepared it (1 yes, 0 no) | `1` | on a page |
| `stat_rma_due_day` | Day of the following month a monthly statistical report is due | `5` | on a page |
| `stat_submitter_title` | Title of the person who submits statistical reports | empty | on a page |
| `stat_surveillance_focal_person` | Surveillance focal person | empty | on a page |
| `statistics.orderOverdueDays` | Days after which a test or a scan without its result counts as overdue | `7` | on a page |
| `statistics.outcomeLateHours` | Hours after which a proposed outcome of a stay counts as waiting too long | `48` | on a page |

The settings of the director's pages (`director_*`), `statistics_ageing_days` and `statistics_payer_categories` are kept with the [billing](billing-and-cashier.md) settings.

How settings work: [configuration](../04-configuration.md).

## Connections

- Services: analytics-core and analytics-feed. The director's pages use operations-core. The department figures are read from the service that owns each record.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (27, in the database of analytics-core, schema `medicuria_analytics`): every table.
- Sends: none (its outbox is bookkeeping).
- Receives: type and time of events, from the worker analytics-feed.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Receives events from clinical, pharmacy, operations and staff services.
- Refund, discount, credit and exemption decisions made here are carried out by billing (M19).

## Not built or not proven

- The official monthly form of the ministry is not in the system. Until it is, the report uses a draft layout and says so on screen and on paper.
- Nothing is sent to the ministry automatically.
- Waiting times at reception, laboratory and pharmacy are not measured. The page says so.
- The feed (analytics-feed) does not run on Spring Boot yet.
- Figures were checked with fictional data only.

## Done when

- [ ] The statistician prepares the report of one full month, and ten figures picked from it agree with the paper registers.
- [ ] The report of a ward that still uses a paper register shows the total typed in and reviewed by another person.
- [ ] The hospital director finds the report under approvals and signs it. The statistician who prepared it is refused when trying to sign.
- [ ] The signed report is printed on the official form, with the hospital's name, code, district and seal.
- [ ] The file for DHIS2 is taken, uploaded by hand, and its answer is recorded on the report.
- [ ] A receptionist and a nurse who open the address of the statistics pages are refused.
- [ ] The director reads the money of one day, and it agrees with the closed cashier sessions of that day.
- [ ] The report and the director's pages are read in French, and the director's pages also on a phone.

## For developers

| Item | Values |
|---|---|
| Module ID | M28 |
| Contracts (`contracts/openapi/`) | `medicuria-director-governance-v1.yaml`, `medicuria-m28-analytics-v1.yaml`, `medicuria-statistics-v1.yaml` |

- 28 December 2026 (written, not checked): feed sources: "Register a source" in the head opens the form; a suspended source has a Correct row button that opens it filled.
