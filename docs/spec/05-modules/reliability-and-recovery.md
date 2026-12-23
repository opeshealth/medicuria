# Reliability and recovery

**State:** Built; not accepted. Checked against the code on 23 December 2026. Restore on a spare machine not done. How the work goes, step by step: [workflow page](../../workflows/24-backup-release-and-going-back.md). All modules: [module table](README.md).

## Purpose

Monitors service health, runs backups, restores in isolation and records incidents.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, IT administrator.
- Users named in the source architecture: SRE; incident commander; recovery approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Service health and capacity | `/workforce/reliability/service-health-and-capacity` | Critical workflow SLIs, dependencies, saturation, backlog and cell scope | Open incident investigation |
| Incident workspace | `/workforce/reliability/incident-workspace` | Timeline, impact, owner, actions, communication and recovery criteria | Record incident action |
| Backup catalogue and verification | `/workforce/reliability/backup-catalogue-and-verification` | Backup time, WAL coverage, keys, objects, integrity and restore evidence | Open backup set |
| Recovery plan and execution | `/workforce/reliability/recovery-plan-and-execution` | Target point, fencing, database, objects, audit, external effects, checks and approvals | Advance verified recovery step |
| Recovery validation and reopening | `/workforce/reliability/recovery-validation-and-reopening` | Reconciliation results, smoke tests, residual risks, egress status and approvals | Authorize scoped reopening |
| Operational telemetry explorer | `/workforce/reliability/operational-telemetry-explorer` | Metrics, traces, redacted logs, correlation, time range and access scope | Inspect failure trace |
| Backup rules and status | `/workforce/reliability/posture` | filters, records, actions | Open record |

## Main workflows

- Life cycle: protected → monitored → incident → recovered → verified; independent restore evidence.
- Monitor, respond, restore in isolation, reconcile and verify before reopening writes or external effects.
- A restore is approved by a second person (fixed).
- Never run `docker compose down -v` on the demo or live.
- Cross-module journey led from here: Platform recovery.

## Settings

Made from the settings register on 23 December 2026 (27 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `ack_minutes_sev1` | Minutes to acknowledge a SEV1 incident | `5` | Yes |
| `ack_minutes_sev2` | Minutes to acknowledge a SEV2 incident | `15` | Yes |
| `ack_minutes_sev3` | Minutes to acknowledge a SEV3 incident | `60` | Yes |
| `ack_minutes_sev4` | Minutes to acknowledge a SEV4 incident | `240` | Yes |
| `backlog_crit` | Backlog critical level (items) | `10000` | Yes |
| `backlog_warn` | Backlog warning level (items) | `1000` | Yes |
| `backup_full_interval_hours` | Hours between full backups | `24` | Yes |
| `backup_night_minute` | Start of the nightly backup (minutes after midnight, 120 = 02:00) | `120` | Yes |
| `backup_retention_days` | Days a full backup is kept | `30` | Yes |
| `certificate_warn_days` | Days before the server certificate ends to start warning | `30` | Yes |
| `disk_warn_free_pct` | Disk warning when less than this share is free (%) | `20` | Yes |
| `error_rate_crit_pct` | Error rate critical level (%) | `5` | Yes |
| `error_rate_warn_pct` | Error rate warning level (%) | `1` | Yes |
| `handOffs.lateAfterMinutes` | Minutes before something waiting between two services is shown as late | `15` | Yes |
| `latency_crit_ms` | Response time critical level (ms) | `2000` | Yes |
| `latency_warn_ms` | Response time warning level (ms) | `800` | Yes |
| `m40.backupPolicies` | Backup policies | none (entered by the hospital) | Yes |
| `m40.server.memoryLimits` | Memory limit for each service (1 = on, 0 = off) | `0` | No |
| `m40.server.restartHungPerHour` | Restarts an hour of a service that no longer answers (0 = never) | `3` | No |
| `m40.server.secondBackupPlace` | Second place for the nightly backup | empty | No |
| `nightly_backup_max_age_hours` | Hours without a new nightly backup set before a warning (0 = not used) | `30` | Yes |
| `saturation_crit_pct` | Saturation critical level (%) | `95` | Yes |
| `saturation_warn_pct` | Saturation warning level (%) | `80` | Yes |
| `server_watch_enabled` | Warn the administrator when the server needs attention (1 = on, 0 = off) | `1` | Yes |
| `signal_freshness_seconds` | Seconds a health signal stays current | `300` | Yes |
| `speed_alarm_p95_ms` | Speed alarm: 95% of requests within (ms) over 5 minutes | `1000` | Yes |
| `speed_alarm_repeat_minutes` | Speed alarm: minutes before the same alarm is sent again | `30` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A backup verification or incident resolution by a second person | `workflowRules.reliability.backup_incident_second_person` | Off | hardcoded | Restore approval stays fixed. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Loss/corruption after recovery; Post-restore repeated external action.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: reliability-core. Contract: 2 files, 56 operations, 56 with a described answer.
- Acceptance: 0 of 49 items in `registers/acceptance/modules/reliability-and-recovery.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- A restore drill on the target topology has not been done.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M40 |
| File stem | reliability-and-recovery |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m40-reliability-v1.yaml`, `medicuria-m40-support-requests-v1.json` |
| Screens | M40-S01, M40-S02, M40-S03, M40-S04, M40-S05, M40-S06, M40-S07 |
| Requirement IDs (`registers/acceptance/specifications/reliability-and-recovery.json`) | M40-SPEC-LIFECYCLE, M40-UX-PERSONAS, M40-UX-WORKFLOW, M40-S01-FIELDS, M40-S01-ACTION, M40-S02-FIELDS, M40-S02-ACTION, M40-S03-FIELDS, M40-S03-ACTION, M40-S04-FIELDS, M40-S04-ACTION, M40-S05-FIELDS, M40-S05-ACTION, M40-S06-FIELDS, M40-S06-ACTION, M40-S07-FIELDS, M40-S07-ACTION, M40-FLOW-W14, M40-SAFETY-H08, M40-SAFETY-H10, M40-UX01, M40-UX02, M40-UX03, M40-UX04, M40-UX05, M40-UX06, M40-UX07, M40-UX08, M40-UX09, M40-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T11, PLATFORM-T12, PLATFORM-W14, PLATFORM-H08 |
| Other acceptance items (`registers/acceptance/modules/reliability-and-recovery.json`) | M40-LIFECYCLE, M40-GATE-FUNCTIONAL, M40-GATE-API, M40-GATE-DATABASE, M40-GATE-WEB, M40-GATE-NATIVE, M40-GATE-SECURITY, M40-GATE-RELIABILITY, M40-GATE-INTEGRATION, M40-GATE-REPORTS, M40-GATE-OPERATIONS, M40-GATE-CLINICAL |
