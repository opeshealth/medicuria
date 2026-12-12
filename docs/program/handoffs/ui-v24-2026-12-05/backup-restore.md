# Nightly database backup and restore drill (local stack, go-live blocker S6)

> **Changed on 12 December 2026.** This note describes the scripts as they were on 5 December. Since then `backup-nightly.sh` needs `MEDICURIA_BACKUP_PASSPHRASE_FILE`, writes an encrypted set (`*.dump.enc`, `globals.sql.enc`, `secrets.tar.gz.enc`) that includes the secrets volume, and reads its own output back; `restore-drill.sh` needs the same passphrase file for such a set; `backup-schedule.sh` installs the nightly crontab line on Linux. The current description is `deploy/recovery/RECOVERY_INVENTORY.md`. The Task Scheduler command below still applies on Windows once the passphrase setting is added to it.

**Status: written and statically tested, never run.** Not a production backup. The production design is `deploy/production/BACKUP_RESTORE_RUNBOOK.md` (WAL + base backups, KMS, object lock, `tools/m40_*`). These scripts only give the local `medicuria-synthetic` stack a nightly logical copy and a way to prove it restores.

## backup-nightly.sh

`deploy/synthetic/backup-nightly.sh`

- Requires `MEDICURIA_BACKUP_DIR`. It must already exist and must be outside the git worktree. It refuses otherwise. There is no default.
- `MEDICURIA_BACKUP_KEEP_DAYS`: how many days to keep. The default is 14.
- Finds the primary. If `pg-a` or `pg-b` is running (failover profile), it asks each one `SELECT pg_is_in_recovery()` and uses the one that answers `f`. It refuses if none does or both do. Otherwise it uses `postgres`. It never uses `pg-witness` (etcd) or the HA `postgres` (haproxy).
- Finds databases with `pg_database` on the primary: every non-template database except `postgres` and the empty `restore_*` targets that `init/db-init.sh` creates. Today these are the `*_synthetic_test` databases created by `init/db-init.sh`.
- Dumps each one with `pg_dump -Fc` through `docker compose exec -T`, as `medicuria_backup_reader`. That role already exists (`init/db-init.sh`: `pg_read_all_data`, BYPASSRLS, cannot write). It connects over the container's local socket, which the image trusts, so no password is read or logged.
- Writes `medicuria-<UTCSTAMP>-<db>.dump` and `medicuria-<UTCSTAMP>.sha256`, and appends to `medicuria-backup.log`, all in that folder. Partial dumps are `.part` files and are removed if a dump fails.
- After a fully successful run only, it deletes files older than the keep period whose names match exactly `medicuria-<8 digits>T<6 digits>Z-<db>.dump` or `medicuria-<stamp>.sha256`, in that folder only. It never deletes the log or anything else.
- Exit code: 0 on success. Any failure gives a `FAIL:` log line and a non-zero exit.

## restore-drill.sh

`deploy/synthetic/restore-drill.sh /path/to/medicuria-<UTCSTAMP>.sha256`

- Checks every file in the set with `sha256sum -c`.
- Starts a new container `medicuria-restore-drill-<random>` from the same `postgres:18.6` digest. It publishes only on `127.0.0.1:<random port>`. The superuser password is generated per run and never printed. It does not touch the compose stack.
- Restores each dump into its own `drill_<db>` database (`--no-owner --no-acl`). It compares the restored table count with the table count in the dump (`pg_restore -l`) and counts all rows.
- Prints one PASS or FAIL line per database and `RESULT: PASS` or `RESULT: FAIL`. Exits 0 only on PASS.
- Removes only the container it created (`docker rm -f <its id>`, also on Ctrl-C or error). It creates no named volume. Docker may leave the image's anonymous data volume; `docker volume prune` is not run on purpose.

## First run (Git Bash)

```bash
mkdir -p /d/medicuria-backups            # any folder outside the repository, ideally another disk
export MEDICURIA_BACKUP_DIR=/d/medicuria-backups
bash "/c/Users/Flex Network/Medicuria-int/deploy/synthetic/backup-nightly.sh"; echo "exit=$?"
tail -n 30 /d/medicuria-backups/medicuria-backup.log
ls -l /d/medicuria-backups
bash "/c/Users/Flex Network/Medicuria-int/deploy/synthetic/restore-drill.sh" /d/medicuria-backups/medicuria-<UTCSTAMP>.sha256
```

Check: exit 0, a `done dumps=N` line in the log, N equal to the number of `*_synthetic_test` databases, and `RESULT: PASS` from the drill. Afterwards `docker ps -a --filter label=medicuria.restore-drill` should be empty.

## Schedule (Windows Task Scheduler, not created)

The source-code GitHub backup task already runs at 02:00. This one runs at 01:00. Run once in an elevated prompt, adjusting the folder and the Git Bash path:

```
schtasks /Create /TN "Medicuria\Nightly database backup" /SC DAILY /ST 01:00 /RL LIMITED /F /TR "\"C:\Program Files\Git\bin\bash.exe\" -lc \"MEDICURIA_BACKUP_DIR=/d/medicuria-backups '/c/Users/Flex Network/Medicuria-int/deploy/synthetic/backup-nightly.sh'\""
```

Docker Desktop must be running and the task must run as the user who owns it. Check with `schtasks /Query /TN "Medicuria\Nightly database backup" /V /FO LIST` (Last Result 0). Run the drill weekly by hand and keep its output.

## What this does not cover

- No off-site copy. The dumps sit on this machine. A disk loss or ransomware takes them too.
- No encryption at rest. The dumps hold all data in clear. Protect the folder (NTFS permissions, BitLocker).
- No point-in-time recovery. You can lose up to a day of data. No RPO or RTO is agreed or claimed. The hospital sets them (S6).
- No KMS keys, secrets volume, certificates or Keycloak/OIDC configuration are backed up. Restoring the real stack also needs the `secrets` volume.
- The drill restores into an empty server without the stack's roles. A dump whose policies or grants name stack roles can fail there. That counts as FAIL, by design. Read the error count.

## Confirm on the first real run

1. `medicuria_backup_reader` can log in over the local socket on `postgres` and, on the failover profile, on `pg-a`/`pg-b` (node.sh sets `local all all trust`; the plain image does too).
2. The database list matches what you expect, with no `restore_*` entries.
3. Binary output through `docker compose exec -T` in Git Bash is not altered: the drill's checksum and restore PASS prove it.
4. Whether drill restores report errors for missing roles. If so, the drill must create those roles (NOLOGIN) first. That needs a decision, not a silent workaround.
5. Free disk space for 14 days of dumps.
