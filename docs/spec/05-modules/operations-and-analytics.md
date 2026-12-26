# Operations and analytics

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Produces hospital statistics, monthly activity reports for the ministry and management dashboards, and shows how fresh the data is.

## Who uses it

- The hospital director, medical director, statistician and finance manager. Department heads see their own figures.
- Jobs with its pages in their menu: Billing officer, Doctor, Finance manager, Hospital director, Medical director, Statistician.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Services send their events to the report data at short intervals. Each figure shows its time.
- The director's pages show approvals, money, activity, staff, quality and complaints.
- An announcement goes to the staff as a message. The director can name an acting director for some days, only one person at a time.
- **All registers** leads the hospital director and the acting director to every register of the hospital, by department, with a search. It holds links only and no figure.
- The statistician prepares the monthly report. The hospital director approves it before it leaves.
- Notifiable diseases are listed as drafts for the weekly report.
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

21 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `export_ttl_hours` | Hours an approved export can be downloaded | `24` | on a page |
| `m28.feed.batchSize` | Events per request of the report feed | `200` | on a page |
| `m28.feed.maxPages` | Requests per pass of the report feed | `100` | on a page |
| `m28.feed.overlapMinutes` | Report data reread window (minutes) | `5` | on a page |
| `m28.feed.runIntervalSeconds` | Report data feed interval (seconds) | `30` | on a page |
| `m28.suppressionPolicies` | Small number suppression in reports | none (the hospital enters it) | on a page |
| `stat_approver_title` | Title of the person who signs statistical reports | empty | on a page |
| `stat_census_method` | How the inpatient census is counted (EXACT_TIME: each stay to the minute; MIDNIGHT: patients present at midnight) | `EXACT_TIME` | on a page |
| `stat_daily_due_hour` | Hour of the next day a daily statistical report is due | `9` | on a page |
| `stat_dhis2_dataset_rma` | DHIS2 data set identifier of the monthly activity report | empty | on a page |
| `stat_dhis2_org_unit` | DHIS2 organisation unit identifier of the facility | empty | on a page |
| `stat_district` | Health district | empty | on a page |
| `stat_facility_code` | Facility code on statistical reports | empty | on a page |
| `stat_facility_name_on_reports` | Facility name printed on statistical reports | empty | on a page |
| `stat_mape_due_weekday` | Weekday after the week ends a weekly statistical report is due (1 = Monday) | `1` | on a page |
| `stat_paper_register_wards` | Wards whose figures come from a paper register | `[]` | on a page |
| `stat_preparer_title` | Title of the person who prepares statistical reports | empty | on a page |
| `stat_region` | Region | empty | on a page |
| `stat_rma_due_day` | Day of the following month a monthly statistical report is due | `5` | on a page |
| `stat_submitter_title` | Title of the person who submits statistical reports | empty | on a page |
| `stat_surveillance_focal_person` | Surveillance focal person | empty | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: analytics-core, analytics-feed. Contract: 3 files, 126 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (27, in the database of analytics-core, schema `medicuria_analytics`): every table.
- Sends: none (its outbox is bookkeeping).
- Receives: type and time of events, from the worker analytics-feed.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Receives events from clinical, pharmacy, operations and staff services.
- Refund, discount, credit and exemption decisions made here are carried out by billing (M19).

## Not built or not proven

- Nothing is sent to the ministry automatically.
- Waiting times at reception, laboratory and pharmacy are not measured. The page says so.
- The feed (analytics-feed) does not run on Spring Boot yet.
- Figures were checked with fictional data only.
- None of the 61 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M28 |
| File stem | operations-and-analytics |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-director-governance-v1.yaml`, `medicuria-m28-analytics-v1.yaml`, `medicuria-statistics-v1.yaml` |
| Screens | M28-S01, M28-S02, M28-S03, M28-S04, M28-S05, M28-S21, M28-S22, M28-S23, M28-S24, M28-S25, M28-S26, M28-S27 |
| Requirement IDs (`registers/acceptance/specifications/operations-and-analytics.json`) | M28-SPEC-LIFECYCLE, M28-UX-PERSONAS, M28-UX-WORKFLOW, M28-S01-FIELDS, M28-S01-ACTION, M28-S02-FIELDS, M28-S02-ACTION, M28-S03-FIELDS, M28-S03-ACTION, M28-S04-FIELDS, M28-S04-ACTION, M28-S05-FIELDS, M28-S05-ACTION, M28-S21-FIELDS, M28-S21-ACTION, M28-S22-FIELDS, M28-S22-ACTION, M28-S23-FIELDS, M28-S23-ACTION, M28-S24-FIELDS, M28-S24-ACTION, M28-S25-FIELDS, M28-S25-ACTION, M28-S26-FIELDS, M28-S26-ACTION, M28-S27-FIELDS, M28-S27-ACTION, M28-UX01, M28-UX02, M28-UX03, M28-UX04, M28-UX05, M28-UX06, M28-UX07, M28-UX08, M28-UX09, M28-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/operations-and-analytics.json`) | M28-LIFECYCLE, M28-GATE-FUNCTIONAL, M28-GATE-API, M28-GATE-DATABASE, M28-GATE-WEB, M28-GATE-NATIVE, M28-GATE-SECURITY, M28-GATE-RELIABILITY, M28-GATE-INTEGRATION, M28-GATE-REPORTS, M28-GATE-OPERATIONS, M28-GATE-CLINICAL |
