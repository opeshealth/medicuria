# Audit and provenance

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/21-privacy-and-activity-log.md). All modules: [module table](README.md).

## Purpose

Captures who did what, to which record and why, keeps the evidence tamper-evident, and gives the privacy and audit officer an advanced audit log.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Privacy and audit officer.
- Users named in the source architecture: Audit reviewer; security investigator; retention approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Audit search | `/workforce/audit/audit-search` | Actor, patient, action, outcome, time, cell and purpose filters | Search authorized evidence |
| Audit event detail | `/workforce/audit/audit-event-detail` | Event ID, actor, subject, policy, timestamp, outcome, correlation and integrity status | Inspect related events |
| Clinical provenance timeline | `/workforce/audit/clinical-provenance-timeline` | Record revisions, signatures, sources, amendments and linked evidence | Open original revision |
| Audit evidence export | `/workforce/audit/audit-evidence-export` | Case, scope, redaction, integrity manifest, recipient and approval | Create controlled evidence export |
| Retention hold and disposal review | `/workforce/audit/retention-hold-and-disposal-review` | Policy, eligible records, legal hold, scope, approvals and disposal evidence | Approve eligible retention action |

## Main workflows

- Life cycle: captured → sealed → archived → verified; retention/disposal authorized and evidenced.
- Search within authorized purpose, inspect evidence and chain, export with control; application users cannot erase audit evidence.
- Every state change writes its audit record in the same transaction.
- Application users cannot erase audit evidence.
- The advanced audit log (owner-approved 10 December) answers who opened a patient's record and why they were allowed.
- Printed output owned here: audit export manifest.

## Settings

Made from the settings register on 23 December 2026 (3 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m34.audit.deliveriesPerSecond` | Records sent to the central log per second, at most | `25` | No |
| `m34.audit.departmentMaxAgeHours` | Hours after which an unconfirmed list of departments no longer opens the log to a head of department | `24` | No |
| `m34.audit.localSealing` | The hospital seals its own audit records | On | No |

No setting is registered for this module yet.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: audit-core, audit-relay. Contract: 1 file, 24 operations, 11 with a described answer.
- Acceptance: 0 of 41 items in `registers/acceptance/modules/audit-and-provenance.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- audit-relay is not yet a Spring Boot application.

## Open decisions for the owner

None recorded.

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
