# Audit and provenance

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/21-privacy-and-activity-log.md). All modules: [module table](README.md).

## What it is for

Records who did what, to which record and why, keeps this evidence safe from change, and shows it in the activity log.

## Who uses it

- The privacy and audit officer, IT administrator and directors see everything. Heads of department see their own department.
- Jobs with its pages in their menu: IT administrator, Medical records officer, Privacy and audit officer.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Each service writes its audit record in the same transaction as the change. The relay sends it to the central log.
- The **activity log** (`/workforce/activity-log`) shows the person's name, staff ID, action and time. It can be filtered and exported.
- It answers "who opened this record?" and why they were allowed.
- Two rights decide what is seen: `m34:activity_all` for the whole hospital and `m34:activity_department` for one department.
- Opening a stored file or a bill is also logged.
- Records are sealed in a chain, so a change can be found. Nobody can edit or delete them.
- Printed here: audit export manifest.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Audit search | `/workforce/audit/audit-search` | Actor, patient, action, outcome, time, cell and purpose filters | Search authorized evidence |
| Audit event detail | `/workforce/audit/audit-event-detail` | Event ID, actor, subject, policy, timestamp, outcome, correlation and integrity status | Inspect related events |
| Clinical provenance timeline | `/workforce/audit/clinical-provenance-timeline` | Record revisions, signatures, sources, amendments and linked evidence | Open original revision |
| Audit evidence export | `/workforce/audit/audit-evidence-export` | Case, scope, redaction, integrity manifest, recipient and approval | Create controlled evidence export |
| Retention hold and disposal review | `/workforce/audit/retention-hold-and-disposal-review` | Policy, eligible records, legal hold, scope, approvals and disposal evidence | Approve eligible retention action |

## Settings

3 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m34.audit.deliveriesPerSecond` | Records sent to the central log per second, at most | `25` | at installation |
| `m34.audit.departmentMaxAgeHours` | Hours after which an unconfirmed list of departments no longer opens the log to a head of department | `24` | at installation |
| `m34.audit.localSealing` | The hospital seals its own audit records | on | at installation |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: audit-core, audit-relay. Contract: 1 file, 24 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (14, in the database of audit-core, schema `medicuria_audit`): every table.
- Sends: none (its outbox is bookkeeping).
- Receives: audit rows of every source, from the worker audit-relay.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every service sends here through the audit relay.
- Privacy cases (M32) and access reviews (M33) read from here.

## Not built or not proven

- The relay (audit-relay) does not run on Spring Boot yet.
- The log has no legal approval as evidence.
- None of the 41 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M34 |
| File stem | audit-and-provenance |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m34-audit-v1.yaml` |
| Screens | M34-S01, M34-S02, M34-S03, M34-S04, M34-S05 |
| Requirement IDs (`registers/acceptance/specifications/audit-and-provenance.json`) | M34-SPEC-LIFECYCLE, M34-UX-PERSONAS, M34-UX-WORKFLOW, M34-S01-FIELDS, M34-S01-ACTION, M34-S02-FIELDS, M34-S02-ACTION, M34-S03-FIELDS, M34-S03-ACTION, M34-S04-FIELDS, M34-S04-ACTION, M34-S05-FIELDS, M34-S05-ACTION, M34-PRINT-P18, M34-UX01, M34-UX02, M34-UX03, M34-UX04, M34-UX05, M34-UX06, M34-UX07, M34-UX08, M34-UX09, M34-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T14, PLATFORM-P18 |
| Other acceptance items (`registers/acceptance/modules/audit-and-provenance.json`) | M34-LIFECYCLE, M34-GATE-FUNCTIONAL, M34-GATE-API, M34-GATE-DATABASE, M34-GATE-WEB, M34-GATE-NATIVE, M34-GATE-SECURITY, M34-GATE-RELIABILITY, M34-GATE-INTEGRATION, M34-GATE-REPORTS, M34-GATE-OPERATIONS, M34-GATE-CLINICAL |
