# Operations and analytics

**State:** Built; not accepted. Checked against the code on 23 December 2026. All modules: [module table](README.md).

## Purpose

Produces hospital statistics, monthly activity reports for the ministry and management dashboards, with freshness and access controls.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, Statistician.
- Users named in the source architecture: Hospital director; authorized analyst.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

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

## Main workflows

- Life cycle: ingested → validated → published → revised; source freshness and access scope visible.
- Select authorized scope, inspect freshness and definitions, drill down and export with disclosure controls.
- The Hospital director approves a statistics report before it leaves the hospital (owner, 10 December).
- Missing patient sex is counted as a data-quality figure, never as a third sex.

## Settings

Made from the settings register on 23 December 2026 (21 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `export_ttl_hours` | Hours an approved export can be downloaded | `24` | Yes |
| `m28.feed.batchSize` | Events per request of the report feed | `200` | Yes |
| `m28.feed.maxPages` | Requests per pass of the report feed | `100` | Yes |
| `m28.feed.overlapMinutes` | Report data reread window (minutes) | `5` | Yes |
| `m28.feed.runIntervalSeconds` | Report data feed interval (seconds) | `30` | Yes |
| `m28.suppressionPolicies` | Small number suppression in reports | none (entered by the hospital) | Yes |
| `stat_approver_title` | Title of the person who signs statistical reports | empty | Yes |
| `stat_census_method` | How the inpatient census is counted (EXACT_TIME: each stay to the minute; MIDNIGHT: patients present at midnight) | `EXACT_TIME` | Yes |
| `stat_daily_due_hour` | Hour of the next day a daily statistical report is due | `9` | Yes |
| `stat_dhis2_dataset_rma` | DHIS2 data set identifier of the monthly activity report | empty | Yes |
| `stat_dhis2_org_unit` | DHIS2 organisation unit identifier of the facility | empty | Yes |
| `stat_district` | Health district | empty | Yes |
| `stat_facility_code` | Facility code on statistical reports | empty | Yes |
| `stat_facility_name_on_reports` | Facility name printed on statistical reports | empty | Yes |
| `stat_mape_due_weekday` | Weekday after the week ends a weekly statistical report is due (1 = Monday) | `1` | Yes |
| `stat_paper_register_wards` | Wards whose figures come from a paper register | `[]` | Yes |
| `stat_preparer_title` | Title of the person who prepares statistical reports | empty | Yes |
| `stat_region` | Region | empty | Yes |
| `stat_rma_due_day` | Day of the following month a monthly statistical report is due | `5` | Yes |
| `stat_submitter_title` | Title of the person who submits statistical reports | empty | Yes |
| `stat_surveillance_focal_person` | Surveillance focal person | empty | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A statistical report approved before it leaves the hospital | `workflowRules.statistics.report_approval_second_person` | On | hardcoded | Owner, 10 Dec: the Hospital director approves a statistics report before it leaves the hospital. |
| A manual statistics entry reviewed by a second person | `workflowRules.statistics.manual_entry_review` | Off | hardcoded | Shortest real path. |
| A data export approved by a second person | `workflowRules.analytics.export_approval` | On | hardcoded | Data leaving the hospital. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: analytics-core, analytics-feed. Contract: 3 files, 120 operations, 118 with a described answer.
- Acceptance: 0 of 61 items in `registers/acceptance/modules/operations-and-analytics.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Live statistics read transactional tables (up to 366-day aggregates); the plan moves them to the facts store.
- analytics-feed is not yet a Spring Boot application.

## Open decisions for the owner

None recorded.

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
