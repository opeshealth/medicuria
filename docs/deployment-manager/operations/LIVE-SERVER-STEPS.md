# Steps on the server that already runs

A new hospital gets all of this from `install-hospital.sh`. An installation made earlier keeps its settings until a person runs these steps. Nothing here has been run.
`$S` is `deploy/synthetic` of the running release, `/opt/medicuria/live.env` the settings file. Do one step at a time, in this order.

| # | What | Command | Effect on staff |
|---|---|---|---|
| 1 | Passphrase, once. Two named people each keep a copy away from the server | `( umask 077; openssl rand -hex 24 > /root/medicuria-backup-passphrase )` | None |
| 2 | Release backups encrypted, the newest five kept | add to live.env: `MEDICURIA_BACKUP_PASSPHRASE_FILE=/root/medicuria-backup-passphrase` and `MEDICURIA_DEPLOY_KEEP_BACKUPS=5` | None. **The next release removes older release backups: copy away any that must stay** |
| 3 | A second place, mounted on the server from another machine or disk, writable for user 10001. The backup is refused there when the mount is missing | add to live.env: `MEDICURIA_BACKUP_NETWORK_DIR=/mnt/<share>` or `MEDICURIA_BACKUP_OFFSITE_DIR=/mnt/<place>`, and `MEDICURIA_BACKUP_HOST_DIR=/opt/medicuria/backups`. The backup folder stays closed (mode 700, administrator of the server): the platform reads only its folder `status` | None. The nightly backup uses it the next night, the backup screen after the next release |
| 4 | The nightly backup | `set -a; . /opt/medicuria/live.env; set +a; export MEDICURIA_BACKUP_DIR=/opt/medicuria/backups MEDICURIA_HOSPITAL_ENV=/opt/medicuria/live.env; bash $S/backup-schedule.sh` then the same with `--install` | None. The line names the `current` link, so it follows every release. A line installed before January 2027 names a release folder: install it once more. Until the first night the administrator gets a notice that no nightly backup is there |
| 5 | One set now, and check it | `bash $S/backup-nightly.sh && bash $S/restore-server.sh /opt/medicuria/backups/medicuria-<stamp>.sha256 --check` | None |
| 6 | Restart of a service that hangs | `bash $S/restart-unhealthy.sh --install` (away again: `--remove`) | None until a service hangs |
| 7 | Memory limits | `docker stats --no-stream` on a busy day first. Every service must be well under its limit in `compose.limits.yaml`. Then add `MEDICURIA_MEMORY_LIMITS=1` to live.env | From the next release. A service over its limit is restarted |
| 8 | The database in a named volume | [NAMED_DATABASE_VOLUME.md](../../../deploy/recovery/NAMED_DATABASE_VOLUME.md), after step 5 | The system stops for the move. Choose a quiet hour |
| 9 | When the certificates end | `bash $S/renew-certificates.sh` shows them, also the one of the web address. Renew with `--apply` after a backup | Showing: none. Renewing: the stack restarts once |
| 10 | Corrected identities and deaths reach scheduling | Nothing by hand: the next `deploy/release/deploy.sh` makes the service login. After it, `check-links.sh` shows no line about scheduling | None |
| 11 | Failures of the services | add to live.env: `MEDICURIA_BACKUP_HOST_DIR=/opt/medicuria/backups` (step 3), then `MEDICURIA_HOSPITAL_ENV=/opt/medicuria/live.env bash $S/error-watch.sh --install` (away again: `--remove`). After five minutes the Server page lists them | None |

The settings file of step 4 goes into the encrypted set. When it holds a password, it is protected as the secrets are.
