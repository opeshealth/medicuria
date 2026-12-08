# Statistical reports: templates, facility identity, DHIS2 submission, large reports (HTTP contract v1, 2026-12-08)

Service: analytics-core. Every path below is relative to `/api/v1/analytics` (the same base the web analytics proxy already forwards to).
This file extends the report workflow that already exists (`stat-reports`, `stat-calendar`, `stat-manual-entries`, `stat-corrections`); nothing
that existed before changes shape, fields are only added.

## Conventions (unchanged from the existing workflow)

- Every `POST` needs the header `Idempotency-Key: <uuid>`. A retry with the same key and body replays the first reply; the same key with another
  body is `409 idempotency_collision`. Missing or malformed key: `422 idempotency_key_required`.
- A body with an unknown field, or malformed JSON, is `400 malformed_request`.
- Errors are always `{"error": "<code>", "details": [<strings>]}`. `details` is usually empty; where it carries something it is said below.
- `401 identity_denied | grant_expired`, `403 permission_denied`, `404 not_found` (also for a record of another facility),
  `503 facility_time_zone_unavailable` apply to every route.
- Every reply carries `Cache-Control: no-store`.
- Timestamps are ISO instants (`2026-11-07T06:00:00Z`), dates `YYYY-MM-DD`, months `YYYY-MM`, ids UUID strings.

## New permission

`m28:stat_template_manage`: create a template version and activate one. Reading needs only `m28:stat_read`.

---

## 1. Assigned report templates

A template is one version of an official form for one report type. A version is never edited or deleted: a change is a new version.
Activation is a separate, append-only record ("version X is in force from month M").

### Template object

```json
{
  "id": "uuid", "reportType": "RMA_MONTHLY", "formName": "Monthly activity report, form 2", "revision": "2026.1",
  "templateKey": "rma-2", "layoutSha256": "<64 hex>", "layoutBytes": 13022, "cells": 148, "mappedCells": 120,
  "createdBy": "uuid", "createdAt": "2026-11-07T06:00:00Z",
  "status": "DRAFT | SCHEDULED | ACTIVE | SUPERSEDED",
  "activations": [{"id": "uuid", "effectiveFrom": "2026-10", "activatedBy": "uuid", "activatedAt": "2026-11-07T06:00:00Z"}],
  "layout": { }
}
```

- `status`: `DRAFT` never activated; `ACTIVE` the version in force for the current month (facility time zone); `SCHEDULED` activated only for a
  later month; `SUPERSEDED` was activated, and is neither in force now nor scheduled.
- `templateKey` is `layout.key`. `cells` counts the cells of the layout, `mappedCells` those with a DHIS2 mapping. `layoutSha256` is the SHA-256 of
  the layout as canonical JSON (keys sorted at every level, no white space, UTF-8) and `layoutBytes` the length of that text.
- `layout` is present only where said below (it can be 512 KB).
- Which version is in force for a period: among the activations of that report type with `effectiveFrom` on or before the month of the period's
  first day, the one with the latest `effectiveFrom`; if two were recorded for the same month, the one recorded last.

### `GET stat-templates?reportType=RMA_MONTHLY` (permission `m28:stat_read`)

`200 {"items": [Template without layout], "total": n}`, newest first. `reportType` is required: `422 invalid_report_type`.

### `GET stat-templates/{id}` (permission `m28:stat_read`)

`200 Template with layout`. Use it to print a report with the template it was prepared with (`report.templateId`). `404 not_found` for an
unknown id or a version of another facility.

### `GET stat-templates/active?reportType=RMA_MONTHLY&period=2026-10-01` (permission `m28:stat_read`)

`period` is the first day of the report period (`YYYY-MM-DD`) or a month (`YYYY-MM`).
`200 Template with layout`, plus `"effectiveFrom": "2026-10"` (the activation that puts it in force for that period).
`404 no_active_template` when none is assigned for that period. `422 invalid_report_type | invalid_period`.

### `POST stat-templates` (permission `m28:stat_template_manage`)

Body: `{"reportType": "RMA_MONTHLY", "formName": "...", "revision": "2026.1", "layout": { }}`

`201 Template without layout`, status `DRAFT`.

- `reportType`: one of the keys of `GET stat-report-types`, else `422 invalid_report_type`.
- `formName`: 1 to 160 characters, no control characters. `revision`: 1 to 20 of letters, digits, dot, underscore, hyphen, starting with a
  letter or digit. Otherwise `422 invalid_template`.
- The same `reportType` and `revision` again: `409 template_exists`, `details` = `[<id of the existing version>]`.
- The layout as canonical JSON (keys sorted, no white space) larger than 512 KB: `422 template_too_large`.
- A layout that fails the rules below: `422 invalid_template_layout`, `details` = up to 20 plain sentences that each say where.

#### Layout rules (the shape of `apps/web/lib/statistics/rma-template.draft.json`)

- Top-level keys, no others: `key`, `version`, `title`, `official`, `note`, `facilityFields`, `sections`, `signatures`.
- `key`: `^[a-z][a-z0-9_.-]{1,59}$`. `version`: must equal the `revision` of the request.
- `title`: `{"en","fr"}` both non-empty, at most 300 characters. `official`: boolean.
- `note`: `{"en","fr"}`, **required when `official` is not `true`** (a form that is not the official one says so); optional when it is.
- `facilityFields`: list (may be empty) of `{"id","label":{"en","fr"}}`, ids unique. `signatures`: list of 1 to 10 `{"role":{"en","fr"}}`.
- `sections`: 1 to 60 of `{"id","title":{"en","fr"},"rows":[...]}`; section ids unique.
- `rows`: 1 to 200 per section; row ids unique in the whole layout. A row is
  `{"id","label":{"en","fr"},"source": null | {"area","indicator","breakdown"?}, "columns"?: [...], "dhis2"?: {...}}`.
  - `source.area` is 3 to 20 lower-case letters, `source.indicator` is `<area>.<name>` (`^[a-z]+\.[a-z][a-z0-9_]{0,79}$`); `breakdown` an object of
    non-empty text values (at most 80 characters) whose keys are the breakdown keys of the statistics contract. A row without `source` is a row
    with `source: null`.
  - `columns`: optional list of 1 to 40 `{"id","label":{"en","fr"},"breakdown":{...},"dhis2"?: {...}}`; column ids unique in the row; `breakdown`
    is required (it may be `{}`).
  - Ids: `^[a-z][a-z0-9_]{0,59}$`.
- A cell is one row and one column. A row without `columns` has exactly one cell, whose column id is `value`.
- **DHIS2 mapping of a cell**: `"dhis2": {"dataElement": "<uid>", "categoryOptionCombo": "<uid>"}` on the column, or on the row itself when the
  row has no `columns` (on a row that has columns it is refused). `categoryOptionCombo` is optional. A uid is 11 characters,
  `^[A-Za-z][A-Za-z0-9]{10}$`. No other key inside `dhis2`. Two cells with the same `dataElement` and `categoryOptionCombo` are refused.
- Unknown keys below the top level are kept as they are and not checked.

### `POST stat-templates/{id}/activation` (permission `m28:stat_template_manage`)

Body: `{"effectiveFrom": "2026-10"}`

`201 Template without layout` (with the new activation in `activations`). `422 invalid_effective_from` when it is not a month between
2000-01 and 2100-12. Earlier versions stay readable; reports already created keep the version they were created with.

---

## 2. Reports and their template

Added to the existing report object (lists, command replies and `GET stat-reports/{id}`):

- `templateId`: the template version the report was prepared with, or `null` for a report that uses the flat table of figures.

`POST stat-reports` accepts one more optional field, `templateId`:

- With `templateId`: `404 not_found` when no such version exists for the facility. It must be a version of the same report type and the version in
  force for `periodStart`, else `409 template_not_in_force` (`details` = `[<id of the version in force>]`, empty when none is). The service records
  `templateKey = layout.key` and `templateVersion = revision`; `templateKey` and `templateVersion` may be left out of the body, and if they are
  sent they must be those two values (`422 invalid_template`).
- Without `templateId`: as before (`templateKey` and `templateVersion` required), `templateId` is `null`.

The template of a report never changes: not when its figures are replaced, not when a newer version is activated, and a revision
(`POST stat-reports/{id}/revision`) keeps the template of the signed report it corrects.

Added to `GET stat-reports/{id}` only:

- `identity`: `null` until the report is signed. Written once, at the signature, from the facility settings in force at that instant, and fixed
  from then on (a later change of a setting does not alter a signed report):

```json
{"facilityCode": "…", "facilityNameOnReports": "…", "district": "…", "region": "…", "dhis2OrgUnit": "…", "dhis2DatasetRma": "…",
 "preparerTitle": "…", "approverTitle": "…", "submitterTitle": "…", "surveillanceFocalPerson": "…", "censusMethod": "EXACT_TIME",
 "snapshotAt": "2026-11-07T06:00:00Z"}
```

  A setting that was empty at the signature is `null` here, never an empty text. Reports signed before this feature have `identity: null`.
- `totalRows`: the number of entries in `content.rows` (`null` when the content has no `rows` list).

## 3. Facility identity and signatory settings

Read with the existing `GET facility-settings`, changed with the existing `POST facility-settings/{settingKey}`
(body `{"value": …, "expectedVersion": n, "reason": "…"}`, permission `m28:source_manage`, errors `422 invalid_setting_value`,
`409 stale_version`, `404 not_found`). `GET facility-settings` is now also open to a holder of `m28:stat_read` (before: `m28:report_read` only).

| key | type | accepted value |
|---|---|---|
| `stat_facility_code` | TEXT | up to 40: letters, digits, space, `. _ / -` |
| `stat_facility_name_on_reports` | TEXT | up to 160: letters (any language), digits, space, `. , ' ’ ( ) / & -` |
| `stat_district` | TEXT | up to 120, same characters |
| `stat_region` | TEXT | up to 120, same characters |
| `stat_dhis2_org_unit` | TEXT | a DHIS2 uid, `^[A-Za-z][A-Za-z0-9]{10}$` |
| `stat_dhis2_dataset_rma` | TEXT | a DHIS2 uid |
| `stat_preparer_title` | TEXT | up to 120, same characters as the name |
| `stat_approver_title` | TEXT | up to 120 |
| `stat_submitter_title` | TEXT | up to 120 |
| `stat_surveillance_focal_person` | TEXT | up to 120 |
| `stat_census_method` | CHOICE | `EXACT_TIME` (default) or `MIDNIGHT` |

- A TEXT setting ships empty (`""`) and may be emptied again by saving `""`. Leading and trailing spaces are removed.
- Setting object of a TEXT: `{"key","type":"TEXT","labelEn","labelFr","value":"","default":"","min":0,"max":<max length>,"pattern":"<regex>","locked":[],"version":n}`.
- Setting object of a CHOICE: the same with `"type":"CHOICE"` and `"options":["EXACT_TIME","MIDNIGHT"]`; the value must be one of the options.
- No DHIS2 user name, password or token is a setting, and none is stored anywhere in this service.

## 4. DHIS2 submission

**What is built: manual upload.** This service has no governed outbound channel to DHIS2 (the integrations service ships FHIR and HL7 adapters
only, no DHIS2 adapter, and analytics-core cannot call it). So the submitter downloads the data value set, uploads it in DHIS2
(Import/Export, data, JSON), and records what DHIS2 answered. Nothing is sent from the server.

### `GET stat-reports/{id}/dhis2` (permission `m28:stat_read`)

```json
{
  "reportId": "uuid", "reportType": "RMA_MONTHLY", "revisionNo": 1, "status": "APPROVED", "contentSha256": "<64 hex>",
  "templateId": "uuid", "templateRevision": "2026.1",
  "dataValueSet": {
    "dataSet": "<uid>", "completeDate": "2026-11-07", "period": "202610", "orgUnit": "<uid>",
    "dataValues": [{"dataElement": "<uid>", "categoryOptionCombo": "<uid>", "value": "41"}]
  },
  "payloadSha256": "<64 hex>",
  "sent": 1,
  "unmapped": [{"sectionId": "inpatient", "rowId": "inp_admissions", "columnId": "value"}],
  "omitted": [{"sectionId": "inpatient", "rowId": "inp_deaths", "columnId": "value", "dataElement": "<uid>", "categoryOptionCombo": null,
               "reason": "MISSING"}]
}
```

- `dataValueSet` is exactly what goes into the file to upload. `payloadSha256` is the SHA-256 of `dataValueSet` as canonical JSON: object keys
  sorted at every level, arrays in the given order, no white space, UTF-8. Every leaf is a text.
- `period`: `yyyyMM` for a month, `yyyyWn` for an ISO week (week-based year, no leading zero: `2026W44`), `yyyyMMdd` for a day, `yyyyQn` for
  a quarter, `yyyy` for a year. Another period: `409 dhis2_period_unsupported`.
- `completeDate`: the date of the signature in the facility time zone. `orgUnit` and `dataSet` are the settings in force now
  (`stat_dhis2_org_unit`, `stat_dhis2_dataset_rma`), so a wrong uid is corrected without signing the report again.
- `value` is the decimal text saved in the report, never rounded. `categoryOptionCombo` is left out of a data value whose cell maps none.
- The figure of a cell is the saved row whose indicator and breakdown are those of the cell (`source.breakdown` merged with the column's
  `breakdown`); the rows are those the web app saves (`indicatorKey` and `dims`, or `indicator` and `breakdown`).
- `unmapped`: cells of the template without a DHIS2 mapping. They are not sent.
- `omitted`: mapped cells that have no figure. They are not sent, and never sent as zero. `reason`:
  `NO_SOURCE` (the row has no source), `NO_FIGURE` (no saved row for this indicator and breakdown), `MISSING`, `NOT_APPLICABLE`, `UNDEFINED`,
  `NOT_CAPTURED` (the status of the saved row; any status other than these and `OBSERVED` is also `NOT_CAPTURED`), `NOT_A_NUMBER` (the saved
  value is empty or not a decimal `-?digits(.digits)`).
  A saved `"0"` with status `OBSERVED` is a real zero and is sent. A saved row without `status` is read as `OBSERVED`.
- `sent` = `dataValueSet.dataValues.length`.

Errors (`details` carries one plain English sentence for each `409` below):

| status | error | when |
|---|---|---|
| 409 | `report_not_signed` | the report is `DRAFT`, `READY` or `RETURNED` |
| 409 | `dhis2_template_missing` | the report has no template (`templateId` is null) |
| 409 | `dhis2_org_unit_missing` | setting `stat_dhis2_org_unit` is empty |
| 409 | `dhis2_data_set_missing` | setting `stat_dhis2_dataset_rma` is empty, or the report type is not `RMA_MONTHLY` (no data set setting exists for it yet) |
| 409 | `dhis2_period_unsupported` | see above |

A `SUPERSEDED` report can still be read here; it can no longer be transmitted.

### Transmission object

```json
{
  "id": "uuid", "reportId": "uuid", "revisionNo": 1, "payloadSha256": "<64 hex>", "channel": "MANUAL_UPLOAD",
  "status": "QUEUED | SENT | ACCEPTED | REJECTED | FAILED", "dataValues": 120,
  "responseSummary": null, "imported": null, "updated": null, "ignored": null, "deleted": null,
  "createdBy": "uuid", "createdAt": "…", "updatedAt": "…",
  "events": [{"status": "QUEUED", "responseSummary": null, "imported": null, "updated": null, "ignored": null, "deleted": null,
              "actorId": "uuid", "occurredAt": "…"}]
}
```

The top-level `status`, `responseSummary` and counts are those of the last event. Events are append-only; nothing is ever edited.

### `POST stat-reports/{id}/transmission` (permission `m28:stat_submit`)

Body: `{"payloadSha256": "<the payloadSha256 of the GET above, for the file that was downloaded>"}`

`201 Transmission`, `channel` `MANUAL_UPLOAD`, `status` `QUEUED`. It records that the submitter took that exact payload to upload.
The status of the report does not change: after DHIS2 accepted the file, record the submission with the existing
`POST stat-reports/{id}/submission` (route `DHIS2_ENTRY`).

| status | error | when |
|---|---|---|
| 422 | `invalid_transmission` | `payloadSha256` is not 64 lower-case hex characters |
| 409 | `payload_changed` | the payload the service builds now has another hash (a setting changed since the download); `details` = `[<current payloadSha256>]`. Download again. |
| 409 | `nothing_to_send` | the payload has no data value |
| 409 | `report_superseded` | a newer signed revision replaced this report |
| 409 | `report_not_signed`, `dhis2_*` | as for the GET |

### `POST stat-reports/{id}/transmission/{tid}/outcome` (permission `m28:stat_submit`)

Body: `{"status": "SENT | ACCEPTED | REJECTED | FAILED", "responseSummary": "…", "imported": 118, "updated": 2, "ignored": 0, "deleted": 0}`

`200 Transmission`. `tid` is the transmission `id`.

- `SENT`: uploaded, DHIS2 has not answered yet (an asynchronous import). `ACCEPTED`: DHIS2 imported it. `REJECTED`: DHIS2 refused it.
  `FAILED`: the upload itself did not work.
- Allowed: `QUEUED` to any of the four; `SENT` to `ACCEPTED`, `REJECTED` or `FAILED`. `ACCEPTED`, `REJECTED` and `FAILED` are final
  (start a new transmission to try again). Otherwise `409 invalid_transition`.
- `responseSummary`: the DHIS2 import summary in the submitter's words, at most 1000 characters; required for `REJECTED` and `FAILED`.
  `imported`, `updated`, `ignored`, `deleted`: optional whole numbers from 0 to 1,000,000 (the DHIS2 import count).
  Anything else: `422 invalid_outcome`.
- `404 not_found` when `tid` is not a transmission of that report.

### `GET stat-reports/{id}/transmissions` (permission `m28:stat_read`)

`200 {"items": [Transmission], "total": n}`, newest first, at most 200.

## 5. Large reports

The web proxy caps a response at 2 MB; the figures of a report can be 2 MB by themselves.

### `GET stat-reports/{id}?withContent=false` (permission `m28:stat_read`)

The existing reply without `content` (everything else, `totalRows` and `identity` included). Without the parameter, or with
`withContent=true`, the reply is the same as before plus the added fields.

### `GET stat-reports/{id}/content?offset=0&limit=500` (permission `m28:stat_read`)

```json
{"reportId": "uuid", "revisionNo": 1, "status": "APPROVED", "version": 4, "contentSha256": "<64 hex>",
 "totalRows": 1840, "offset": 0, "limit": 500,
 "rows": [ ],
 "content": {"digest": "…", "template": {"key": "…", "version": "…"}, "areas": ["inpatient"]}}
```

- `rows`: `content.rows[offset .. offset+limit)`, in the saved order. `content`: every other key of the saved content (never `rows`).
- Without `offset` and `limit`: all rows (`offset` 0, `limit` = `totalRows`). With either one: `offset` defaults to 0 and `limit` to 500.
- `offset` 0 or more, `limit` 1 to 2000: otherwise `422 invalid_pagination`. An `offset` past the end gives `rows: []`.
- A content without a `rows` list: `totalRows` 0, `rows` `[]`, `content` whole.
- `contentSha256` is the hash of the whole saved content, not of a page. Read all pages against the same `version`.

## Error codes added (HTTP status)

`no_active_template` 404; `template_exists`, `template_not_in_force`, `report_not_signed`, `report_superseded`, `dhis2_template_missing`,
`dhis2_org_unit_missing`, `dhis2_data_set_missing`, `dhis2_period_unsupported`, `payload_changed`, `nothing_to_send` 409;
`invalid_template_layout`, `template_too_large`, `invalid_effective_from`, `invalid_transmission`, `invalid_outcome` 422.
Already existing codes used here: `invalid_report_type`, `invalid_period`, `invalid_template`, `invalid_pagination`, `invalid_transition`,
`invalid_setting_value` (422 or 409 as before).

## Audit and outbox

Every command writes one audit event and one outbox event (ids, status and version only): `m28.stat_template.create`, `m28.stat_template.activate`,
`m28.stat_transmission.queue`, `m28.stat_transmission.outcome`. Reading the DHIS2 file is not audited by itself; a downloaded or sent file is
recorded with the existing `POST outputs`, body `{"kind":"EXPORT_DHIS2","subject":"STAT_REPORT","reportId":"<id>","rows":<number of data values>}`
(permission `m28:stat_read`). `EXPORT_DHIS2` is accepted only with subject `STAT_REPORT` (else `422 invalid_output`); it counts in the report's
`outputs.exported` and is audited as action `EXPORT_DHIS2` on the report (outbox `m28.stat_report.export_dhis2`).

## Storage (migrations V012 and V013 of analytics-core)

V013 widens the kind check of `stat_report_outputs` to accept `EXPORT_DHIS2`; existing rows are untouched.


`stat_templates`, `stat_template_activations` and `stat_report_transmissions` are insert-only (update, delete and truncate are refused by the
database, for its owner too), under forced row level security per cell and facility. `stat_reports` gains `template_id` (fixed from the first
draft) and `identity` (written once, in the update that signs the report).
