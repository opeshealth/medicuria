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
     again. The database is **not** put back by itself: if a
     migration already ran, somebody decides whether to restore the backup taken in the first step.

The demo (https://medicuria.hospital:13443) and live (app.medicuria.com) use the same steps; only their
settings files differ (see AGENTS.md section 7).

## Live without outages: `deploy/live/deploy-release.sh` (20 December 2026)

Until now live was updated by building every image on the Contabo server (4 vCPU, 8 GB), which held the CPU at
100% for minutes and slowed every screen, then recreating services, which made each one disappear for one to two
minutes. Both stop with this path.

1. **GitHub builds, the server only downloads.** `publish-images.yml` runs on every push to `main` (and by hand,
   with `services` = a list, `all`, or empty to detect changes). It builds only the services whose files changed,
   pushes `ghcr.io/opeshealth/medicuria-<service>:<sha>` and `:main` with the workflow's own `GITHUB_TOKEN`, and
   points `<sha>` at the existing `:main` image for every unchanged service, so every commit has a full set.
2. **On the server**, from the release folder of that commit:
   ```sh
   cd /opt/medicuria/releases/<sha>          # git archive of exactly <sha>, hashes checked as in AGENTS.md section 7
   echo <sha> > .release-sha                 # lets the script confirm the folder matches
   bash deploy/live/deploy-release.sh <sha>
   ```
   It logs in to GHCR from a token file, tags every running image as `:pre-<sha>`, then runs
   `deploy/release/deploy.sh --target live`: `pg_dumpall` and secrets backup first, pull, migrations, then the swap,
   then the sign-in and readiness checks. On success it points `/opt/medicuria/current` at the release and keeps the
   newest three `:pre-*` sets (`MEDICURIA_KEEP_PRE_RELEASES`).
3. **Overlap swap.** For each changed service the new container starts *next to* the old one
   (`--scale <svc>=2 --no-recreate`). The old one keeps answering until the new one is healthy; then the old one is
   taken off the network (out of DNS), given `MEDICURIA_SWAP_DRAIN_SECONDS` (default 15) to finish requests, and stopped.
   If the new one never becomes healthy it is removed and the old one never stopped serving. Services where two copies
   would be unsafe are recreated the classic way (short gap): `oidc-issuer` and `staff-signin` (sign-in codes and
   sessions live in one process), `tls-edge` (owns the public port), the workers `m13-feed-relay`,
   `m07-nutrition-delivery`, `analytics-feed`, `audit-relay`, any service without a healthcheck, and any listed in
   `MEDICURIA_SWAP_NO_OVERLAP`. `MEDICURIA_SWAP_MODE=recreate` turns overlap off entirely. Only changed services are
   swapped, so a web-only change touches only `web`.
4. **Rollback.** A failure during the swaps puts every swapped service back on the image recorded before the deploy
   (`deploy/release/rollback.sh`, automatic). To undo a release that finished, run
   `bash deploy/live/rollback-release.sh <sha>`: it restarts each service on its `:pre-<sha>` image without pulling.
   Neither restores the database; restore the `pre-release-*.sql.gz` dump only on purpose.

**Owner setup, once (nothing secret goes in git):**
- GHCR packages: either make each `medicuria-*` package public (GitHub → opeshealth → Packages → package settings →
  visibility), or keep them private and give the server a token.
- Token: a fine-grained or classic token of the opeshealthsystems account with **read:packages only**, saved on the
  server as `/opt/medicuria/ghcr.token` (`chmod 600`), and the account name in `/opt/medicuria/ghcr.user`. The
  script refuses a token file with looser permissions and logs out of the registry when it ends.
- Package access for the workflow: each package's "Manage Actions access" must give `opeshealth/medicuria` write
  access (automatic when the workflow created the package). Run `publish-images` once by hand with `services=all`
  so every `:main` image exists.
- First image-based deploy on live: the databases were migrated by hand with psql, so run once with
  `--baseline-ledger` (see `deploy/release/README.md`).
- Retire the old `/opt/medicuria/live-<sha>.sh` build scripts; do not build images on the server again.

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

## Document store: where images and attachments are kept

Owner decision, 19 December 2026: images and attachments (portal message files, emergency case documents, incident
photos, imaging images) are kept on the hospital's backup server or backup drive, never in the database. The database
keeps only who stored what, when, and the file's SHA-256 (operations V1140). The service is operations-core
(`DocumentStore`, contract `contracts/openapi/medicuria-operations-document-store-v1.yaml`).

- **The setting.** Inside the container the store is `MEDICURIA_DOCUMENT_STORE_ROOT` (compose sets
  `/mnt/medicuria-documents`). On the host it is bound from `MEDICURIA_DOCUMENT_STORE_HOST_DIR`. There is no
  built-in path: with the variable empty or the folder missing, uploads and downloads answer 503
  `document_store_not_configured` / `document_store_unavailable`, and the screens say so.
- **At installation** the hospital chooses either a local backup drive (a second disk mounted on the server) or a
  network backup server (an NFS or SMB share mounted on the server), and sets `MEDICURIA_DOCUMENT_STORE_HOST_DIR` to
  that mount point. The folder must be writable by uid/gid 10001 (the service user).
- **Demo:** `MEDICURIA_DOCUMENT_STORE_HOST_DIR` defaults to `D:/MedicuriaBackups/documents` (created on first start).
- **Live (app.medicuria.com):** `/opt/medicuria/documents`, a mount point of the mounted backup disk. Before the first
  deploy with V1140: mount the backup disk there (add it to `/etc/fstab`), `chown 10001:10001 /opt/medicuria/documents`,
  and add `MEDICURIA_DOCUMENT_STORE_HOST_DIR=/opt/medicuria/documents` to `/opt/medicuria/live.env`.
- **Layout:** `<root>/sha256/<aa>/<bb>/<sha256>`. Each file is written to a temporary file, fsynced and renamed, so a
  power cut never leaves half a file under a real name. The same bytes are kept once. Nothing is ever deleted; a
  retraction is a new row. A file whose bytes no longer match its SHA-256 is never served (409
  `document_integrity_failed`).
- **Backup:** the store is itself on backup storage; the nightly backup copies the database (metadata), and the
  document folder should be mirrored to the second backup target the hospital uses (offsite or second disk).
- **Limits** are facility settings (M31): `document_store_max_bytes` (default 10 MiB) and
  `document_store_media_types` (default JPEG, PNG, WebP, PDF, DICOM stored only).
- **Permissions** (operations audience): `documents:read` to list and download, `documents:attach` to store. The
  production grants come from `services/identity/db/job_roles_document_store_v1.sql` (apply after
  `job_roles_support_request_v1.sql`): every job that already does emergency, nursing, doctor, imaging, blood bank, director or
  portal-reply work receives both on its next grant rebuild; an administrator can switch them off per cell in the permission catalogue.
- **Kinds of stored file** (operations audience): `documents:kind_ward_record`, `_ed_case`, `_incident`, `_imaging_study`,
  `_blood_register` and `_portal_message` limit a person to the kinds named; a person with none of them keeps every kind. Production:
  `services/identity/db/job_roles_document_kinds_v1.sql` (apply after `job_roles_reception_tasks_v1.sql` and after the operations service
  of the same release), then the grant rebuild. The demo and live receive them from `pilot-roles.catalog`.
- **Reception tasks** (clinical audience): `nursing_task:desk_perform` lets reception add, start, finish and reopen its own department
  tasks (clinical V1159). The production grant comes from `services/identity/db/job_roles_reception_tasks_v1.sql` (apply after
  `job_roles_document_store_v1.sql`): every job that registers patients and records arrivals receives it on its next grant rebuild. The
  demo and live receive it from `pilot-roles.catalog` through `refresh-personas.sh`, which also withdraws `nursing_task:create` and
  `nursing_task:read` from the receptionist.
- **Patients' own files** (portal V350): portal-core checks the thread is the patient's, then stores the file through its own service
  client. Set `MEDICURIA_PORTAL_DOCUMENTS_BASE_URL`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET`, `_AUDIENCE` on portal-core (all or
  none) and give that client an operations workforce grant holding only `documents:read` and `documents:attach`. Without them the
  patient's upload answers 503 `document_store_not_configured`.
- **Retraction:** a wrong file is retracted by a new row naming it, with or without a replacement file; the reason is required when
  there is no file. The retracted file is kept.

## Service links added in rounds 2 and 3 (19 December 2026)

Static values are in `deploy/synthetic/compose.e2e.yaml` (demo, and live through the same file). Per-stack secrets and ids are
written into the secrets volume by `deploy/synthetic/init/round3-links.sh`: `secrets.sh` runs it on a new stack and
`refresh-personas.sh` on an existing one. Nothing secret is committed.

| Variable | Service | Demo (where set) | Live needs |
|---|---|---|---|
| `MEDICURIA_PORTAL_PRIVACY_BASE_URL`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_AUDIENCE` | portal-core | compose.e2e.yaml | Same file; the issuer is `https://app.medicuria.com/oidc`, so `_TOKEN_ENDPOINT` follows `MEDICURIA_SYNTHETIC_ISSUER` |
| `MEDICURIA_PORTAL_PRIVACY_CLIENT_SECRET` | portal-core | service.env (round3-links.sh); issuer client `medicuria-synthetic-m18-privacy` with `m32:policy_evaluate` | Run round3-links.sh through refresh-personas.sh, then restart oidc-issuer |
| `MEDICURIA_PORTAL_SCHEDULING_BASE_URL`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_AUDIENCE` | portal-core | compose.e2e.yaml | Same file |
| `MEDICURIA_PORTAL_SCHEDULING_CLIENT_SECRET` | portal-core | service.env; issuer client `medicuria-synthetic-m18-scheduling` with `m02:read,m02:read_patient` | As above |
| `MEDICURIA_OPERATIONS_HR_BASE_URL` | operations-core | compose.e2e.yaml (`https://hr-api-synthetic.test:8443`) | Same file (https only) |
| `MEDICURIA_OPERATIONS_INSURANCE_BASE_URL` | operations-core | compose.e2e.yaml (`https://insurance-api-synthetic.test:8443`) | Same file (https only) |
| `MEDICURIA_PORTAL_API_ORIGIN`, `MEDICURIA_PORTAL_OIDC_AUDIENCE` | web | compose.yaml and compose.e2e.yaml (already present) | Same files |
| `MEDICURIA_PORTAL_EVENT_RELAY_*`, `MEDICURIA_PORTAL_DISPATCHER_*` and three files under `/run/medicuria` (`chart_choices_client_secret`, `sms_choices_client_secret`, `dispatcher_password`) | portal-core | compose.e2e.yaml; clients `medicuria-synthetic-m18-chart-choices` (`portal.consent.feed`) and `medicuria-synthetic-m18-sms-choices` (`m37:consent_feed`) | round3-links.sh, `refresh-ops-grants.sh`, then `init/portal-dispatcher.sh` in the `db-init` container after the portal migrations and before portal-core is recreated |
| `MEDICURIA_M13_REFUSALS_*` (`BASE_URL`, `TOKEN_ENDPOINT`, `CLIENT_ID`, `AUDIENCE`, `CLIENT_SECRET_FILE`) | m13-feed-relay | a service client with `pharmacy.refusal.feed` at clinical-core; not set up yet | without it the relay still carries prescriptions, but prescribers are not told of a refusal |
| `MEDICURIA_M01_PROGRAMMES_*` and `/run/medicuria/m01_programmes_client_secret` | clinical-core | compose.e2e.yaml + service.env; client `medicuria-synthetic-m01-programmes` with `programmes:outbox:command` | round3-links.sh, then restart oidc-issuer and recreate clinical-core |
| `MEDICURIA_HR_CARD_SIGNING_KEY` | hr-payroll-core | service.env, random 48 hex characters | round3-links.sh on the live volume; never in `live.env` in git |
| `MEDICURIA_OPERATIONS_PUBLIC_IDENTITY_CELL`, `_FACILITY` | operations-core | service.env (the stack's facility); falls back to `MEDICURIA_M19_CAPTURE_CELL/FACILITY` | round3-links.sh; the facility profile must also be filled in (M31) or the answer stays `configured:false` |
| `MEDICURIA_INSURANCE_REMINDERS_BASE_URL`, `_TOKEN_ENDPOINT`, `_CLIENT_ID`, `_CLIENT_SECRET_FILE`, `_AUDIENCE`, `_MAX_ATTEMPTS`, `_RETRY_SECONDS`, `_LEASE_SECONDS`, `_BATCH`, `_INTERVAL_SECONDS`, `_TIMEOUT_SECONDS` | insurance-core | compose.e2e.yaml | Same file |
| `MEDICURIA_INSURANCE_REMINDERS_SERVICE_ACTOR_ID`, `_SCOPES` and `/run/medicuria/reminders_client_secret` | insurance-core | service.env; client `medicuria-synthetic-m20-reminders` with `m37:create` plus an operations workforce grant (`seed/ops_grants.txt`) | round3-links.sh, then `refresh-ops-grants.sh` |
| `MEDICURIA_REFERRALS_REMINDERS_*` (same names) | referrals-core | compose.e2e.yaml + service.env; client `medicuria-synthetic-m16-reminders` | As for insurance |
| `MEDICURIA_SPECIALTY_BILLING_*` (same names) and `/run/medicuria/billing_client_secret` | specialty-core | compose.e2e.yaml + service.env; client `medicuria-synthetic-m17-sessions` with `m19:session_capture` plus an operations workforce grant | As for insurance |
| M37 role routes `role:INSURANCE_OFFICER`, `role:REFERRAL_COORDINATOR` and templates `M20_PAYER_CHASE`, `M16_REFERRAL_ANSWER` | operations-core | `m37-seed` service (seed-m37-routing.mjs reads `m37-seed/role-routes.json`): insurance officer job and receptionist job | Run `m37-seed` once on live too |
| `MEDICURIA_OPS_MORTUARY_DEATH_GATE_MODE` | operations-core | `synthetic-unlinked` in compose.e2e.yaml (with the three synthetic switches) | `deny` in compose.live.yaml until `clinical-http` (`_BASE_URI`, `_TOKEN`) is configured |
| IT administrator: `m31:read,create,amend`, `m35:replay_request,replay_review,app_review`, `m36:gateway` | issuer personas | `init/pilot-roles.catalog` (itadmin, applied to the IT administrator job) | Production job-role catalogue |

Order on an existing stack: secrets-init with `refresh-personas.sh`, restart `oidc-issuer`, `refresh-ops-grants.sh` in the seed container,
recreate `portal-core`, `hr-payroll-core`, `operations-core`, `insurance-core`, `referrals-core`, `specialty-core`, then run `m37-seed`. Recreating portal-core,
insurance-core or referrals-core before the script has run stops them at start-up (partial connection), by design.

## Staff sign-in back channel: screen lock and emergency-access PIN step-up (19 December 2026)

The web server calls staff-signin's back channel (`/internal/unlock`, `/internal/screen-lock-settings`, `/internal/step-up`) with one
shared secret. Without it the screen lock falls back to sign-out and **M33 emergency access answers 503** (`pin_check_unavailable`)
while the hospital setting `emergency_access_pin_recheck` is on (default on, staff-signin V432).

| Variable | Service | Value |
|---|---|---|
| `MEDICURIA_SIGNIN_UNLOCK_SECRET` | staff-signin | In `staff-signin/service.env` on the secrets volume; at least 32 characters, never the redeem secret |
| `MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET_FILE` | web | `/run/medicuria/staff_signin_unlock_secret` (web secrets subpath, owned 1000:1000, mode 400) |
| `MEDICURIA_STAFF_SIGNIN_INTERNAL_URL` | web | `http://staff-signin:8095` (backend network only) |

- **Demo and live (same files):** `deploy/synthetic/init/staff-signin-init.sh` generates the secret once (kept on every later run) and
  writes both copies; `compose.staff-signin.yaml` gives web the two variables and makes it wait for `staff-signin-init`.
  Nothing secret is in git.
- **Order on an existing stack (demo and live):**
  1. Back up first (live: `pg_dumpall` and the secrets volume to `/opt/medicuria/backups`).
  2. `docker compose ... up --no-deps staff-signin-init` (runs V432 and writes the secret).
  3. Rebuild and recreate `staff-signin`, then recreate `web` (`--no-build --no-deps --force-recreate`), and wait with `readiness.sh`.
  4. Check staff sign-in, lock and unlock the screen, and open the emergency access drawer: a wrong PIN is refused and audited
     (`medicuria_signin.audit` kind `PIN_STEP_UP_DENIED`), the right one opens access.
- **Live:** do not put the secret in `/opt/medicuria/live.env`; it lives only on the secrets volume. To rotate it, delete the
  `MEDICURIA_SIGNIN_UNLOCK_SECRET` line from `staff-signin/service.env`, rerun `staff-signin-init`, and recreate staff-signin and web together.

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

### Allowed edit: pharmacy R003 (19 December 2026)

`services/pharmacy-core/db/runtime-authority/R003__m13_counts_counselling_authority.sql` now drops each `*_scope`
policy before creating it (as R004 does), so a fresh install no longer fails with
"policy stock_counts_scope already exists". The end state is unchanged. A database that already applied the old
R003 still holds the old SHA-256 in the migrator ledger, and the migrator refuses the file with
"checksum differs from the applied version". After taking the usual backup, refresh the stored checksum once:

```sh
sum=$(sha256sum services/pharmacy-core/db/runtime-authority/R003__m13_counts_counselling_authority.sql | cut -d' ' -f1)
psql -v ON_ERROR_STOP=1 -v sum="$sum" <pharmacy database> <<'SQL'
UPDATE medicuria_migrator.applied SET sha256 = :'sum'
 WHERE file = 'services/pharmacy-core/db/runtime-authority/R003__m13_counts_counselling_authority.sql';
SQL
```

Hash the file from the release folder (LF line endings, as packed by `git archive`), and check the `file` value
matches the row already in `medicuria_migrator.applied`. Re-running R003 is not needed.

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
