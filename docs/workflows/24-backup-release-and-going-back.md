# 24. Backup, release and going back

**Who:** IT administrator and the person who keeps the server.

```mermaid
flowchart TD
  A[Checks before starting] --> B[Backup, read back in full] --> C[New version fetched]
  C --> D[Rehearsal on a copy of the data]
  D -->|Fails| E[Nothing changed]
  D -->|Passes| F[Services changed group by group, each checked]
  F -->|Fails| G[Services go back; the data stays]
  F -->|Passes| H[Final checks, done]
```

## Nightly backup

1. A backup is made each night. On a server set up with `install-hospital.sh` the server's own clock starts it at 01:15, and sets older than 14 days go by themselves ([runbook](../deployment-manager/operations/RUNBOOK.md)). The two settings `backup_night_minute` and `backup_retention_days` below belong to the backup of the recovery service, not to that one.
2. **Backups**, `/workforce/reliability/backup-catalogue-and-verification`: check each morning that last night's backup is there.
3. **Recovery**, `/workforce/reliability/recovery-plan-and-execution`: plan and record a restore exercise.
4. Keep a second copy on another machine or drive.
5. A night that failed, a backup the platform cannot see and a copy that was not made each give a notice to the IT administrator. The reason is in `medicuria-backup.log` in the backup folder.

## Release

1. Tell the departments, and have the paper sheets ready.
2. Run the release script for the chosen version. It does the steps of the diagram in order. The commands are in [the release guide](../../deploy/release/README.md).
3. Sign in, open a patient, and check one page of each department.
4. **Service health**, `/workforce/reliability/service-health-and-capacity`: nothing is red.

## Going back

- If a step fails after the first service was changed, the script puts the earlier services back.
- The database is never put back by itself, because work done since the backup would be lost. Restoring a backup is a decision of the hospital.
- After going back, the script switches off the payment checks that the earlier version cannot answer. The next good release switches them on again.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| The backup cannot be read back | The release does not start. Repair the backup first. |
| The rehearsal fails | Nothing was changed. Give the message to the developers. |
| Another release is running | The second one does not start. Wait for the first to end. |
| Little disk space is left | Free space before the release. |

Never remove the data volumes of the installation (`docker compose down -v`).

## Settings

| Setting | Default |
| --- | --- |
| `backup_night_minute` | 120, minutes after midnight: 02:00 |
| `backup_retention_days` | 30 |
| `nightly_backup_max_age_hours` | 30 |
| `disk_warn_free_pct` | 20 |
| `certificate_warn_days` | 30 |
| `m40.server.secondBackupPlace` | empty: choose one |
| `m40.server.nightFreeSpaceGb` | 2, in GB |
| `m40.server.restartHungPerHour` | 3 |

## Not built

- Undoing a release together with its data by one button.

## For developers

`deploy/release/deploy.sh`, `deploy/release/rollback.sh`, `deploy/synthetic/backup-schedule.sh`, `deploy/synthetic/restore-drill.sh`, `deploy/synthetic/restore-server.sh`.
