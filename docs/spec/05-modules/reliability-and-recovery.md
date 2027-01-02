# Reliability and recovery

**Stage: 3 Checked.** The IT administrator can see the health of the services, take encrypted backups, restore one database into a separate empty one after the hospital director's approval, and follow an incident to its end.

**Next step to the following stage:** the hospital's IT person checks last night's backup and does a restore exercise without help.

**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes, for the IT administrator only: a backup every night, with a copy in a second place.

Step by step: [backup, release and going back](../../workflows/24-backup-release-and-going-back.md).

## What it is for

Watches the services, makes backups, restores them safely and records incidents. For the IT administrator and the hospital director.

## How the work goes

- A backup runs every night at a chosen time, encrypted and checked. A copy goes to a second place when one is given.
- A restore from the page is asked for by the IT administrator and approved by the hospital director, unless the hospital chose that one person may do both (`restore_needs_second_person`). It goes into a separate empty database, never over the working one. A lost server is restored with a script: [operations](../09-operations.md).
- The administrator is told the same day when the nightly backup of the server failed, is late or cannot be seen, and when a place switched on for copies is not connected or refuses a backup. The server writes how the night ended into a folder of its own, `status`, without any backup or key in it, so the backup folder can stay closed to the services.
- The nightly backup does not start when it would fill the disk.
- The recovery pages guide and record the steps; the work itself is done on the server.
- The pages show health, free space, late backups and warnings. A service that hangs is restarted.
- **Health** also shows "Links between services": what waits, since when, and messages nobody received. They can be sent again, or marked as told another way with the name and time.
- **Server and services** lists the failures of the last 24 hours: service, kind, place in the program, version, count and time, never a word about a patient. The administrator is told when many come within an hour and when the memory is almost full. It works once `error-watch.sh` is installed on the server: [operations](../09-operations.md).
- An incident is recorded, followed, solved, and confirmed by a second person.

## Screens

| Screen | Address |
|---|---|
| Service health | `/workforce/reliability/service-health-and-capacity` |
| Incidents | `/workforce/reliability/incident-workspace` |
| Backups | `/workforce/reliability/backup-catalogue-and-verification` |
| Recovery | `/workforce/reliability/recovery-plan-and-execution` |
| Checks before reopening | `/workforce/reliability/recovery-validation-and-reopening` |
| Technical events | `/workforce/reliability/operational-telemetry-explorer` |
| Backup rules and status | `/workforce/reliability/posture` |

## Settings

48 settings.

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
| `backup_copy_every_hours` | Hours between two copies of the backups to the second place | `1` | on a page |
| `backup_full_interval_hours` | Hours between full backups | `24` | on a page |
| `backup_late_after_hours` | Hours after its time when an automatic backup counts as late | `6` | on a page |
| `backup_night_minute` | Start of the nightly backup (minutes after midnight, 120 = 02:00) | `120` | on a page |
| `backup_policy_needs_second_person` | The backup objectives are approved by another person than the one who wrote them (1 = yes, 0 = no) | `1` | on a page |
| `backup_retention_days` | Days a full backup is kept | `30` | on a page |
| `backup_retry_minutes` | Minutes before a failed backup is tried again | `15` | on a page |
| `certificate_warn_days` | Days before the server certificate ends to start warning | `30` | on a page |
| `disk_warn_free_pct` | Disk warning when less than this share is free (%) | `20` | on a page |
| `error_rate_crit_pct` | Error rate critical level (%) | `5` | on a page |
| `error_rate_warn_pct` | Error rate warning level (%) | `1` | on a page |
| `errors_warn_per_hour` | Failures in the services within an hour before a warning (0 = none) | `10` | on a page |
| `failover_max_lag_kb` | Most data (KB) the standby may be behind and still take over | `1024` | on a page |
| `failover_synchronous` | Confirm every save on both database servers (1 = on, 0 = off) | `1` | on a page |
| `failover_takeover_seconds` | Seconds without contact before the standby database takes over | `30` | on a page |
| `handOffs.lateAfterMinutes` | Minutes before something waiting between two services is shown as late | `15` | at installation |
| `incident_check_needs_second_person` | A solved incident is confirmed by another person than the one who handled it (1 = yes, 0 = no) | `1` | on a page |
| `latency_crit_ms` | Response time critical level (ms) | `2000` | on a page |
| `latency_warn_ms` | Response time warning level (ms) | `800` | on a page |
| `m40.backupPolicies` | Backup policies | none (the hospital enters it) | on a page |
| `m40.server.errorReceiver` | Address of the failure receiver inside the hospital (empty = none) | empty | at installation |
| `m40.server.memoryLimits` | Memory limit for each service (1 = on, 0 = off) | `0` | at installation |
| `m40.server.nightFreeSpaceGb` | Free space the nightly backup must leave on its disk (GB, 0 = not checked) | `2` | at installation |
| `m40.server.restartHungPerHour` | Restarts an hour of a service that no longer answers (0 = never) | `3` | at installation |
| `m40.server.secondBackupPlace` | Second place for the nightly backup | empty | at installation |
| `memory_crit_pct` | Memory shown as full from (%) | `95` | on a page |
| `memory_warn_pct` | Memory shown as almost full from (%) | `85` | on a page |
| `nightly_backup_max_age_hours` | Hours without a new nightly backup set before a warning (0 = not used) | `30` | on a page |
| `processor_crit_pct` | Processor load shown as too high from (%) | `100` | on a page |
| `processor_warn_pct` | Processor load shown as high from (%) | `80` | on a page |
| `saturation_crit_pct` | Saturation critical level (%) | `95` | on a page |
| `saturation_warn_pct` | Saturation warning level (%) | `80` | on a page |
| `server_watch_enabled` | Warn the administrator when the server needs attention (1 = on, 0 = off) | `1` | on a page |
| `signal_freshness_seconds` | Seconds a health signal stays current | `300` | on a page |
| `speed_alarm_p95_ms` | Speed alarm: 95% of requests within (ms) over 5 minutes | `1000` | on a page |
| `speed_alarm_repeat_minutes` | Speed alarm: minutes before the same alarm is sent again | `30` | on a page |
| `backup_check_needs_second_person` | A backup is checked by another person than the one who recorded it (if not, the same person may) | `1` | on a page |
| `restore_needs_second_person` | Putting a backup back is approved by another person than the one who asked (if not, the same person may) | `1` | on a page |
| `recovery_start_needs_second_person` | A recovery is authorised by another person than the one who planned it (if not, the same person may) | `1` | on a page |
| `recovery_reopen_needs_second_person` | After a recovery, the services are reopened by a person who neither planned nor authorised it (if not, the same person may) | `1` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: reliability-core. Contract: 2 files, 58 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (25, in the database of reliability-core, schema `medicuria_reliability`): every table.
- Sends: backup alerts to M37.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Watches every service. Warnings go to [notifications](notifications.md).

## Not built or not proven

- The list of failures has not been seen with a real server yet, nor the optional receiver (GlitchTip) started.
- Copies in the second places are never removed by the platform when their keeping time is over: that place fills up in the end, and the administrator is then told.
- When the whole server is down nobody is told by it: a check from outside needs a place the hospital chooses.
- Restoring a whole server on a real spare machine. It is rehearsed on GitHub with invented data only.
- Take-over by a second server, heavy load, and 72 hours of work without a stop.
- Automatic tests use invented data; they are not hospital approval.

## Done when

- [ ] For seven nights in a row the backup is there in the morning, checked, with its copy in the second place.
- [ ] The IT administrator restores last night's backup on a spare machine; a patient, a payment and a document are found in it. The time it took is written down.
- [ ] The person who asked for a restore cannot approve it, unless the hospital switched that off; switching it off took two people.
- [ ] A failed backup and a nearly full disk reach the IT administrator as a warning.
- [ ] A service is stopped as an exercise: the health page shows it and an incident is recorded to its end.
- [ ] Two people keep the backup passphrase away from the server and have both opened a backup with it.
- [ ] Other jobs are refused these pages, and the pages are correct in French.

## Reference

| Item | Values |
|---|---|
| Module | M40, `reliability-and-recovery` |
| Contracts (`contracts/openapi/`) | `medicuria-m40-reliability-v1.yaml`, `medicuria-m40-support-requests-v1.json` |
