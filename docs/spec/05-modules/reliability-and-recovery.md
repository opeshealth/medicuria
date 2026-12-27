# Reliability and recovery

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/24-backup-release-and-going-back.md). All modules: [module table](README.md).

## What it is for

Watches the health of the services, runs backups, restores them safely and records incidents.

## Who uses it

- The IT administrator and hospital director.
- Jobs with its pages in their menu: Hospital director, IT administrator.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- A backup runs every night at a time that is a setting. A copy goes to a second place when one is given (`m40.server.secondBackupPlace`).
- Backups are encrypted and checked.
- A restore is approved by a second person and done apart from the working system first.
- The pages show health, space, late backups and warnings. A service that hangs is restarted.
- **Health** also shows "Links between services": what waits, since when, and messages nobody received. They can be sent again, or marked as told another way with the name and time.
- An incident is recorded, followed and closed.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Service health and capacity | `/workforce/reliability/service-health-and-capacity` | Critical workflow SLIs, dependencies, saturation, backlog and cell scope | Open incident investigation |
| Incident workspace | `/workforce/reliability/incident-workspace` | Timeline, impact, owner, actions, communication and recovery criteria | Record incident action |
| Backup catalogue and verification | `/workforce/reliability/backup-catalogue-and-verification` | Backup time, WAL coverage, keys, objects, integrity and restore evidence | Open backup set |
| Recovery plan and execution | `/workforce/reliability/recovery-plan-and-execution` | Target point, fencing, database, objects, audit, external effects, checks and approvals | Advance verified recovery step |
| Recovery validation and reopening | `/workforce/reliability/recovery-validation-and-reopening` | Reconciliation results, smoke tests, residual risks, egress status and approvals | Authorize scoped reopening |
| Operational telemetry explorer | `/workforce/reliability/operational-telemetry-explorer` | Metrics, traces, redacted logs, correlation, time range and access scope | Inspect failure trace |
| Backup rules and status | `/workforce/reliability/posture` | filters, records, actions | Open record |

## Settings

32 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `ack_minutes_sev1` | Minutes to acknowledge a SEV1 incident | `5` | on a page |
| `ack_minutes_sev2` | Minutes to acknowledge a SEV2 incident | `15` | on a page |
| `ack_minutes_sev3` | Minutes to acknowledge a SEV3 incident | `60` | on a page |
| `ack_minutes_sev4` | Minutes to acknowledge a SEV4 incident | `240` | on a page |
| `backlog_crit` | Backlog critical level (items) | `10000` | on a page |
| `backlog_warn` | Backlog warning level (items) | `1000` | on a page |
| `backup_auto_enabled` | Automatic backups (1 = on, 0 = off) | `1` | on a page |
| `backup_auto_verify` | Automatic checking of each backup (1 = on, 0 = off) | `1` | on a page |
| `backup_full_interval_hours` | Hours between full backups | `24` | on a page |
| `backup_night_minute` | Start of the nightly backup (minutes after midnight, 120 = 02:00) | `120` | on a page |
| `backup_retention_days` | Days a full backup is kept | `30` | on a page |
| `certificate_warn_days` | Days before the server certificate ends to start warning | `30` | on a page |
| `backup_policy_needs_second_person` | The backup objectives are approved by another person than the one who wrote them (1 = yes, 0 = no) | `1` | on a page |
| `disk_warn_free_pct` | Disk warning when less than this share is free (%) | `20` | on a page |
| `incident_check_needs_second_person` | A solved incident is confirmed by another person than the one who handled it (1 = yes, 0 = no) | `1` | on a page |
| `error_rate_crit_pct` | Error rate critical level (%) | `5` | on a page |
| `error_rate_warn_pct` | Error rate warning level (%) | `1` | on a page |
| `failover_max_lag_kb` | Most data (KB) the standby may be behind and still take over | `1024` | on a page |
| `failover_synchronous` | Confirm every save on both database servers (1 = on, 0 = off) | `1` | on a page |
| `failover_takeover_seconds` | Seconds without contact before the standby database takes over | `30` | on a page |
| `handOffs.lateAfterMinutes` | Minutes before something waiting between two services is shown as late | `15` | at installation |
| `latency_crit_ms` | Response time critical level (ms) | `2000` | on a page |
| `latency_warn_ms` | Response time warning level (ms) | `800` | on a page |
| `m40.backupPolicies` | Backup policies | none (the hospital enters it) | on a page |
| `m40.server.memoryLimits` | Memory limit for each service (1 = on, 0 = off) | `0` | at installation |
| `m40.server.restartHungPerHour` | Restarts an hour of a service that no longer answers (0 = never) | `3` | at installation |
| `m40.server.secondBackupPlace` | Second place for the nightly backup | empty | at installation |
| `nightly_backup_max_age_hours` | Hours without a new nightly backup set before a warning (0 = not used) | `30` | on a page |
| `saturation_crit_pct` | Saturation critical level (%) | `95` | on a page |
| `saturation_warn_pct` | Saturation warning level (%) | `80` | on a page |
| `server_watch_enabled` | Warn the administrator when the server needs attention (1 = on, 0 = off) | `1` | on a page |
| `signal_freshness_seconds` | Seconds a health signal stays current | `300` | on a page |
| `speed_alarm_p95_ms` | Speed alarm: 95% of requests within (ms) over 5 minutes | `1000` | on a page |
| `speed_alarm_repeat_minutes` | Speed alarm: minutes before the same alarm is sent again | `30` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: reliability-core. Contract: 2 files, 56 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (25, in the database of reliability-core, schema `medicuria_reliability`): every table.
- Sends: backup alerts to M37.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Watches every service. Warnings go to notifications (M37).
- Leads this path across modules: platform recovery.

## Not built or not proven

- Losing and restoring a whole server is rehearsed on GitHub with fictional data. It has not been done on a real spare machine.
- Take-over by a second server, heavy load and 72 hours of work are not proven.
- None of the 49 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
