# Release deploy from prebuilt images

A release is one git commit. Each service has one image, `ghcr.io/opeshealth/medicuria-<image>:<full sha>`
(list: `registers/published-images.json`, written by the release workflow). Demo, live and every hospital **pull** those
images. While the workflows on GitHub do not run, no new image is published: the server makes its own, see "Live without a registry". Expected time of a release that pulls: 5–10 minutes (pull 1–4, backup 1–2, migrations under 1, swaps about
30–60 s per changed service).

Files:
- `deploy/synthetic/compose.images.yaml` — overlay: every built service uses the published image (`build:` removed,
  `pull_policy: always`), plus the one-shot `migrator` service (profile `release`). The failover nodes (`pg-ha`) stay local.
- `deploy/release/deploy.sh <sha> [--target demo|live] [--baseline-ledger] [--dry-run]`. `--dry-run` lists the files that would be applied, the steps
  that run again and the services in swap order, and changes nothing.
- `deploy/release/payment-rules.sql`: run by the scripts only. After going back it switches the payment-before-service checks off, because the earlier
  clinical service cannot answer them; the next successful deploy switches the same ones on again.
- `deploy/release/rights-before.sh`: run by the scripts only. Keeps the rights of the staff accounts before they are renewed, and puts them back when
  the services go back, because an earlier service refuses a sign-in that carries a right it does not know.
- `deploy/release/rollback.sh --target demo|live [--state <file>]`

## Demo (owner PC, Git Bash)

```bash
cd /d/Medicuria && git pull --ff-only
bash deploy/release/deploy.sh "$(git rev-parse HEAD)" --target demo
```

The script sets the AGENTS.md section 7 environment itself. Backups go to `D:/MedicuriaBackups`.

## Live (Contabo)

```bash
cd /opt/medicuria/releases/<sha>   # a checkout (or git archive) of exactly <sha>: compose files, init scripts, migrations
bash deploy/release/deploy.sh <sha> --target live
```

Reads `/opt/medicuria/live.env`; compose files `compose.yaml compose.e2e.yaml compose.live.yaml compose.staff-signin.yaml
compose.identity.yaml compose.images.yaml`; backups to `/opt/medicuria/backups`. Set `MEDICURIA_COMPOSE_PROJECT` if the live
project is not `medicuria-synthetic`. Point `current` at the release folder after success, as before.
If the GHCR packages are private, the server needs `docker login ghcr.io` once with a read-only token (never stored in the repo).

### Live without a registry: the server makes its own images

`deploy/live/deploy-release.sh` runs the script above and keeps the earlier images for going back. `<sha>` is the full commit.

```bash
R=/opt/medicuria/releases/<sha>          # the git archive of <sha>, unpacked, checksums compared
echo <sha> > $R/.release-sha; cd $R
bash deploy/live/build-images.sh <sha>                                          # 1. repeat until it ends with "done"
bash deploy/live/deploy-release.sh <sha> --images-local --rehearse --backup /opt/medicuria/backups/<file>.sql.gz   # 2.
bash deploy/live/deploy-release.sh <sha> --images-local --dry-run                # 3. read the list
L=/opt/medicuria/backups/release-<sha>.log                                      # 4. the release, in tmux
tmux new -d -s release "bash deploy/live/deploy-release.sh <sha> --images-local >> $L 2>&1; echo ended with exit code \$? >> $L"
tail -F $L                                 # look at it; Ctrl-C ends only the looking
```

- Before the commit, run `bash deploy/release/release-files.sh write`. A forgotten file is then named before anything is built.
- **Never run step 4 in the bare SSH session.** Without `tmux`, use `systemd-run --unit=medicuria-release --collect --working-directory=$R --setenv=HOME=$HOME -p KillMode=mixed -p TimeoutStopSec=1h -p StandardOutput=append:$L -p StandardError=append:$L bash deploy/live/deploy-release.sh <sha> --images-local`. It is good when the log says `== live runs <sha>`.
- To stop it: `tmux send-keys -t release C-c`, or `systemctl stop medicuria-release`. Once is enough: the step at hand is finished, then the script goes back. Never use `kill -9`: then nothing goes back, and you run `bash deploy/release/rollback.sh --target live --images-local`.
- `build-images.sh` makes one image at a time and touches no container. It stops below 1.2 GB of free memory or 12 GB of disk; the same command then goes on. It leaves out the type check of the web app, so use it only for a commit whose checks passed. Build in a quiet hour.
- **Keep every release folder that a running image names in its label, and the one `current` points to.** An unchanged image is used again from there. This lists them: `docker ps -q | xargs docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' | sort | uniq -c`.
- The rehearsal needs about 2.5 GB of free memory. It tries the database, not the services, the sign-in or the screens.
- The release does not start while a service is `NOT-READY` or unhealthy. Repair it first.
- To undo a finished release: `bash deploy/live/rollback-release.sh <sha> --images-local`. The migrations stay. Some services then stay on the new version, because the earlier one cannot work with the new database; the script says which. Undo files in `services/<service>/db/undo` are never run by a script: read one first, highest number first.

## What it does, in order
1. Preflight: no other release is running on the machine (a lock, where `flock` exists: every Linux server); every SQL file under `services/*/db` has a place (migrator, sign-in list, identity list, capture grant), or the script names it and does not start; checkout is at `<sha>` with no local changes under `deploy/`; compose renders; every image exists (`docker manifest inspect`); ≥10 GB free (`MEDICURIA_DEPLOY_MIN_FREE_GB`). Records the image of every running service in `release-previous-<stamp>.env`.
2. Backup: `pg_dumpall` (gzipped) and a tar of the secrets volume, `pre-release-<stamp>-<sha12>*` in the backup dir. Files are mode 600 — they hold keys. With `MEDICURIA_BACKUP_PASSPHRASE_FILE` (the passphrase file of `backup-nightly.sh`) both are encrypted and end in `.enc`; `deploy/recovery/RECOVERY_INVENTORY.md` gives the command that opens them. Every release backup is kept unless `MEDICURIA_DEPLOY_KEEP_BACKUPS=<n>` says how many of the newest to keep. `compose.pgdata.yaml` is added when the named database volume exists, `compose.backup-share.yaml` when `MEDICURIA_BACKUP_NETWORK_DIR` is set.
3. `docker compose pull`. With `--images-local` no registry is asked: the images were made on the machine (`deploy/live/build-images.sh`), and each must carry the commit
   in its label `org.opencontainers.image.revision`, or that of an earlier release folder with the same source.
   `--rehearse [--backup <file>] [--secrets <file>]` runs steps 5 and 6 twice on a copy of its own (`medicuria-rehearsal-<time>`: own network, no port, one small
   database server), compares the rows of every table and removes the copy; the running stack is not touched and nothing is deployed.
4. Rehearsal: the backup is restored into a throw-away PostgreSQL container and every waiting migration runs there first. A failure here leaves the
   running stack untouched. `MEDICURIA_DEPLOY_REHEARSAL=0` leaves it out; `MEDICURIA_DEPLOY_REHEARSAL_MEMORY` (default 1g) limits it.
5. Group by group: migrate the databases of the group, swap its services one at a time (`readiness.sh --wait 600`), check the sign-in page. Order:
   roles catalogue (when an `init/*.catalog` or its scripts changed), staff sign-in; billing and privacy, the identity rights, HR; clinical; then the
   issuer, never before the clinical service that accepts its tokens; `token-check.mjs` proves with real reads that the services accept them;
   pharmacy; the other services. A `V` file with the line `-- Apply R<number> straight after this file` goes in one transaction with that `R` file; `db/apply-together.txt` of a service names more such pairs. Only services whose image, settings or rights changed are swapped.
6. The log engine (sources, `audit-core`, then `audit-relay`), then the web app last.
7. Sign-in page returns 200 (`MEDICURIA_SIGNIN_URL` to override), optional `MEDICURIA_SIGNIN_SMOKE` command, full `readiness.sh`, 0 unhealthy containers.
8. Any failure after the first swap runs `rollback.sh` (images only, from the compose folder that ran before) and lists the migrations that stay.
   A service that the migrated database needs (`KEEP_SERVICE` in the state file) stays on the new version once it runs well.
   **The database is never rolled back automatically**; the dump path is printed.

The backup in step 2 is read back in full: it must hold every database of the server, and the secrets archive must hold `relay.json`.

## First image-based deploy on an existing stack: `--baseline-ledger`
Databases created by `db-init.sh` have no migration ledger (`medicuria_migrator.applied`), so the migrator would re-run
`V001…`. The script refuses until you baseline once: point `MEDICURIA_BASELINE_SERVICES` at the `services/` folder of the
release that is **running now** (on live the default is the `current` link; its migrations are already applied), and add `--baseline-ledger`:

```bash
git -C /d/Medicuria archive <running-sha> services | tar -x -C "$SCRATCH"   # scratch dir, removed afterwards
MEDICURIA_BASELINE_SERVICES="$SCRATCH/services" bash deploy/release/deploy.sh <new-sha> --target demo --baseline-ledger
```

Every file taken as applied is printed and proved first, read-only, by what it left in the database: a table, column, index, constraint, trigger, policy,
function text or grant (`baseline-proof.pl`, needs perl). The first one that is missing stops the script; nothing is recorded. A file that only changed
rows, or whose objects a later file replaced, is printed as `NOT PROVABLE`: check those by hand. `--dry-run --baseline-ledger` does the same check.

Never run `docker compose down -v`. Rollback by hand: `bash deploy/release/rollback.sh --target live`.
