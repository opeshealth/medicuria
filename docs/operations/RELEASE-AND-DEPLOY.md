# Release and deploy

Plain-English guide for the owner and the operators. It explains how a change reaches the demo, live and the
hospitals, how often hospitals are updated, and what to do when an update fails.

## Why this changed

Until December 2026 every deploy compiled the whole system on a laptop and could take hours. A hospital system
should not be built on the machine that runs it. From now on GitHub builds each change once, publishes ready-made
images, and every server (demo, live, each hospital) only downloads and starts them. A normal update then takes
minutes, and every site runs exactly the same tested images.

## How a change flows

1. **Pull request.** Work goes on a short branch and opens a pull request to `main`.
2. **Checks.** The `release-gate` workflow runs the fast checks on every pull request: migration numbering
   (`tools/check_migration_order.py`), module boundaries, no hardcoded hospital settings, facility settings and job
   menus up to date, module acceptance records, and the web TypeScript compile. The other existing workflows
   (backend tests, browser tests) run as before. A red check blocks the merge.
3. **Merge.** Once the checks pass the pull request is merged to `main`.
4. **Images published.** The `publish-images` workflow builds each service image once and publishes it to the
   GitHub container registry (GHCR), tagged with the commit (`<sha>`). Nothing is compiled on a server.
5. **Deploy pulls.** On the server, `deploy/release/deploy.sh <sha>` downloads the images for that commit. It does
   the following, in order, and stops at the first failure:
   - **Backup:** `pg_dumpall` and the secrets volume to the backups folder (`/opt/medicuria/backups` on live).
   - **Migrations:** applies the new database migrations. The migrator refuses files that are out of order.
   - **Swap:** starts the new containers one service at a time and waits until each is ready.
   - **Sign-in check:** a staff member must be able to sign in, and the public pages must answer from outside.
   - **Rollback:** if any step after the backup fails, the previous release (the `current` link) is started
     again. If a migration already ran, the database is restored from the backup taken in the first step.

The demo (https://medicuria.hospital:13443) and live (app.medicuria.com) use the same steps; only their
settings files differ (see AGENTS.md section 7).

## Release cadence for hospitals

- **Scheduled release once a month.** Hospitals receive one tested release per month, announced in advance with
  a short list of what changes for staff.
- **Urgent fixes when needed.** A fix for patient safety, security or a broken workflow is released as soon as it
  has passed the checks, without waiting for the monthly date.
- **Outside clinic hours.** Updates are applied at night or at weekends in the hospital's own time zone (default
  Africa/Douala), never during a busy clinic. Emergency and ward services keep running; the swap is one service at
  a time and each update starts with a backup.
- The demo and live are updated after every merge; hospitals get the monthly release.

## Installing a new hospital

A new hospital installs from the same published images; nothing is compiled on site.

1. Prepare the site using [deploy/production/REQUIRED_INPUTS.md](../../deploy/production/REQUIRED_INPUTS.md):
   server, network, certificates, backup storage and key custody.
2. Install Docker, copy the release files and the hospital's settings file (hospital name, seal, fees, roles,
   time zone) chosen at installation. Every value can be changed later by administrators.
3. Run the same pull-based deploy for the chosen release. It creates the databases, runs every migration from
   the start, and checks sign-in.
4. `deploy/installer/` today holds only a hardware inventory helper (`redfish_inventory.py`, with tests), used to
   record the server's hardware during site preparation. It is not yet a full installer; the steps above are the
   current path.
5. For sites with poor internet, the images can be downloaded once and carried on a disk (`docker save` /
   `docker load`), so the hospital never needs to build anything.

## Migration numbering rules

Each service (`services/<name>`) keeps its own numbering. Database changes live in `db/migration` (`V` files) and
runtime permissions in `db/runtime-authority` (`R` files).

- **Per service.** Numbers are unique within one service and one kind. Two services may both have a V700.
- **Always above main.** A new migration must have a higher number than the highest one already on `main` for
  that service. The live migrator refuses a file that would run "in the past".
- **Never edit a merged migration.** Once on `main` it may already have run on a hospital database. To change
  something, add a new migration. The only exception is a file listed with its reason in
  `registers/migration-edit-allowlist.json` (kept empty).
- Check before pushing: `python tools/check_migration_order.py --working-tree`.

## When a deploy fails

1. **Do not panic and do not delete anything.** Never run `docker compose down -v` on the demo or live: it
   deletes the databases.
2. **Let rollback finish.** The deploy script restarts the previous release automatically. Check that staff can
   sign in again.
3. **If sign-in still fails**, restore the backup taken at the start of that deploy (see
   [deploy/production/BACKUP_RESTORE_RUNBOOK.md](../../deploy/production/BACKUP_RESTORE_RUNBOOK.md)) and start the
   previous release.
4. **Record it.** Note the commit, the step that failed and the error in the tracker, then fix it with a normal
   pull request. Do not patch files by hand on the server.
5. **Tell the hospital** if staff noticed an interruption, with the time it started and ended.
