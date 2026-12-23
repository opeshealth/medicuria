# Recovery inventory

What "the system" is for recovery: everything that must come back, where it lives, and how it is backed up today. Written for the independent review of 9 December 2026 (report 01, R1 and R2). Read with [RESTORE_SEQUENCE.md](RESTORE_SEQUENCE.md) and `deploy/production/BACKUP_RESTORE_RUNBOOK.md`.

A row marked **gap** has no tested recovery path. Closing a gap needs its owner's decision; this file records it, it does not close it.

Changed on 12 December 2026: the nightly set is encrypted and now holds the whole secrets volume (section 3), the start scripts no longer delete a stack by default (section 6), and the database can live in a named volume (section 1). None of this has been run against a live stack yet; each row says so.

## 1. Databases (PostgreSQL 18.6)

| Item | Synthetic stack | Backed up by | Status |
|---|---|---|---|
| Every service database created by `deploy/synthetic/init/db-init.sh` (22 M40 targets over 21 databases) | `*_synthetic_test` | `backup-nightly.sh` (every database on the primary) and the M40 targets in `deploy/synthetic/backup/targets.yml` | Archives exist. A full restore with owners and grants has not yet been shown to pass. |
| Staff sign-in: staff IDs, password and PIN hashes (argon2id, no separate pepper), lockout state, sign-in audit | `signin_synthetic_test`, schema `medicuria_signin`, created by `init/staff-signin-init.sh` | `backup-nightly.sh`; M40 target `staff-signin` (added 9 December 2026) | Target added; restore not yet witnessed. Its migration ledger is `signin_migrations`, not `medicuria_migrator.applied`: the runbook's step 6 check does not fit it. |
| `restore_*` databases | empty restore targets | not backed up (by design) | Recreated by `db-init.sh` from the targets file. |
| The database files themselves | Single database: a nameless Docker volume mounted at `/var/lib/postgresql` in the `postgres` container (the `postgres:18` path; not `/var/lib/postgresql/data`). Failover set: named volumes `pg-a-data`, `pg-b-data`. | The dumps above. The volume itself is not copied. | **gap until moved**: a nameless volume is left behind by `docker compose down` and deleted by `down -v`. Move it to the named volume `medicuria-synthetic_pgdata` with [NAMED_DATABASE_VOLUME.md](NAMED_DATABASE_VOLUME.md) (written, not yet run). |
| `medicuria_*_fence` schemas | cell write fence | not M40 targets (by design) | Commissioning sets them per database; never restored from a backup. |

The guard `BackupTargetsContextTest.everyDatabaseOfTheStackIsATargetOrARecordedExclusion` fails the build when an init script creates a database that is neither a target nor a recorded exclusion.

## 2. Cluster globals

| Item | Backed up by | Status |
|---|---|---|
| Roles, role attributes (NOBYPASSRLS, NOINHERIT and so on), memberships, role settings | `backup-nightly.sh` writes `medicuria-<stamp>-globals.sql.enc` (encrypted) from `pg_dumpall --globals-only --no-role-passwords` | Added 9 December 2026, encrypted since 12 December 2026. No passwords: after a restore every login role needs its password set from `db/role_passwords` and `db/backup_roles` in the secrets archive (section 3). |
| Grants and row-level security policies | inside each database dump; restored with owners and grants by `restore-drill.sh` once the roles exist | Drill changed 9 December 2026; not yet run against a real set. |

## 3. Secrets and keys (secrets volume `medicuria-synthetic_secrets`, written by `init/secrets.sh`, `init/staff-signin-init.sh` and `init/identity-init.sh`)

Since 12 December 2026 `backup-nightly.sh` puts the **whole secrets volume** into every nightly set as `medicuria-<stamp>-secrets.tar.gz.enc`, encrypted, and fails the night when that archive cannot be read back, holds fewer than 20 files, or lacks the patient-data key. Every row below is therefore in the set. "Not witnessed" means: no person has yet restored it from a set and watched the stack work.

| Item | Path in the secrets volume | Needed for | Status |
|---|---|---|---|
| **Patient-data key** (AES-256, made once per stack) | `clinical-core/service.env`, line `MEDICURIA_TEST_DATA_KEY_B64` | clinical-core seals patient registry data, emergency intake and the patient search index with it. **Without this key the database dumps cannot be read**, whatever else is restored. It cannot be regenerated. | In the nightly set; the backup checks it is there. Restore not witnessed. |
| Database administrator and per-service role passwords | `db/postgres_password`, `db/role_passwords`, `db/backup_roles`, and each `<service>/service.env` | Starting the database and letting each service log in. | In the nightly set. Restore not witnessed. |
| Token-signing private key | `issuer/signing.pk8` (copy of `probe/signing.pk8`) | Staff sign-in tokens. Regenerating it signs every staff member out. | In the nightly set. Restore not witnessed. |
| Identity-proof signing key | `clinical-core/identity-proof.pk8`, public half in `scheduling-core/identity-proof-keys/` | M01 signs identity proofs that M02 checks. | In the nightly set. Restore not witnessed. |
| The stack's own certificate authority (public certificate only), TLS keystores and trust stores | `issuer/tls.p12`, `tls-edge/tls.p12`, `db/server.crt`, `db/server.key`, `*/truststore.p12`, `web/ca.pem`, `tls-edge/ca.pem`, `m37-seed/ca.pem`, `m37-roster-token/ca.pem` | Encrypted connections between the services. The authority's private key is thrown away when `secrets.sh` ends, so no new certificate can be issued from a restored volume. Certificates expire (`MEDICURIA_SYNTHETIC_CERT_DAYS`, default 825 days; 90 on a stack made before 22 December 2026): a set older than that restores expired certificates. | In the nightly set. Restore not witnessed. `renew-certificates.sh` renews them on a stack that keeps its data. |
| Staff sign-in database password and redeem secret shared with the issuer | `staff-signin/service.env`, `issuer/staff_signin_redeem_secret` | Staff sign-in; the two belong together. | In the nightly set (one archive, so always a matching pair). Restore not witnessed. |
| Audit relay signing key | `audit-relay/signing.pk8` | Signing audit batches. | In the nightly set. Restore not witnessed. |
| Service client secrets (each service's own login at the issuer) and the web app's database logins | `issuer/service_clients`, `issuer/client_secret`, the `*_client_secret` files, `clinical-peer-tokens/clients.json`, `m37-roster-token/client.json`, `m37-seed/`, `identity/`, `web/service.env` | Services calling each other; the access administration screens. | In the nightly set. Restore not witnessed. |
| M40 backup logins and the facility backup key | `reliability-core/backup/*` | Opening the M40 archives in the `backup-archive` volume. | In the nightly set. The key must still be held off the server (see the passphrase row). |
| **The backup passphrase** | Not in any volume and not in the set: the first line of the file named by `MEDICURIA_BACKUP_PASSPHRASE_FILE` on the server | Opening every file of a nightly set. | `install-hospital.sh` asks for the names of two holders before it installs. **gap** on an installation made before 23 December 2026: the hospital has to name them. A set without its passphrase is lost. |

### Other volumes of the stack

| Volume | What it holds | Needed for a restore? |
|---|---|---|
| `medicuria-synthetic_authority` | Read-only grant scripts printed by the worker images at start (`init/gen-authority.sh`). No secrets. | No. Written again at the next start. Not backed up. |
| `medicuria-synthetic_clinical-peer-tokens`, `medicuria-synthetic_m37-roster-token` | Short-lived tokens that two small services fetch again every few minutes, using client secrets from the secrets volume. | No. Fetched again after start. Not backed up. |
| `medicuria-synthetic_backup-archive` | The M40 archives that reliability-core writes (encrypted with the facility backup key). | They are backups themselves. Copies leave the server only when a destination is turned on in the Backups screen. **Deleted by `down -v`.** |
| `medicuria-synthetic_pgdata` or the nameless database volume | The database files (section 1). | Yes: this is the data. |

## 4. Identity issuer configuration

| Item | Path | Status |
|---|---|---|
| Issuer address, staff sign-in public and internal addresses | `issuer/issuer_url`, `issuer/staff_signin_url`, `issuer/staff_signin_internal_url` | **gap**: rebuilt by the init scripts from compose settings; not captured with a backup set. |
| Persona file (synthetic only) and demo-persona switch | `issuer/personas.txt`, `issuer/demo_personas` | Synthetic only; not a production item. |
| Production identity design | `deploy/production` has no staff sign-in | **gap**: the identity owner (M33) decides which design goes live. |

## 5. Other stores and release identity

| Item | Status |
|---|---|
| Object and document stores (attachments, imaging, printables) | One folder on the server (`MEDICURIA_DOCUMENT_STORE_HOST_DIR`). In the nightly set as `medicuria-<stamp>-documents.tar.gz.enc` from that setting, or, when it is not given, from the folder the running operations-core uses. Restore: open it like the secrets archive and unpack it into the same folder, keeping the numeric owners. Restore not witnessed. |
| Chart values and image digests of the running release | Images carry `org.opencontainers.image.revision` only once PR G lands; record the deployed digests with each backup set. |

## 6. What can delete the stack, and what stops it

| Action | What it does | Guard since 12 December 2026 |
|---|---|---|
| `up.sh`, `e2e/up-e2e.sh` | Used to begin with `docker compose down -v`: database, secrets (with the patient-data key), backups and backup key gone. | They keep an existing stack and say so. They delete only with `MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything`, and on the live stack only with `MEDICURIA_LIVE_WIPE=yes-delete-the-live-hospital-data` as well. `.pilot-keep` still stops them altogether. `up.sh --down` is refused on a stack that holds data. (`deploy/synthetic/data-guards.sh`, `tests/synthetic_wipe_guard.test.mjs`) |
| `docker compose down` typed by hand | Removes the containers. With a nameless database volume the next start has an empty database. | None possible for a typed command. Move the database to the named volume. |
| `docker compose down -v` typed by hand | Deletes every volume of the stack. | None possible. Never run it on a stack that holds data. |

The stack is "live" for the guard when `MEDICURIA_LIVE=1` is set, when the overlay named in `MEDICURIA_SYNTHETIC_EXTRA_COMPOSE` has "live" in its name, or when its containers were started with `compose.live.yaml`.

## 7. Which backups exist, and what runs them

| Backup | Encrypted | Scheduled | Covers |
|---|---|---|---|
| M40 automatic backups (reliability-core, `AutoBackup`) | Yes, AES-256-GCM with the facility backup key | Yes, by the service itself while reliability-core runs: on by default, every 24 hours, each archive checked, kept 30 days (facility settings) | The data schemas in `deploy/synthetic/backup/targets.yml`. Not the roles, not the secrets, not the patient-data key. The archives and their key sit in volumes that `down -v` deletes. Whether reliability-core runs on the live server has to be checked there. |
| `backup-nightly.sh` | Yes since 12 December 2026 (it was clear text before) | `install-hospital.sh` schedules it on a new hospital. On an older installation **only when somebody installs it**: `backup-schedule.sh --install` adds one crontab line. On Windows use Task Scheduler. | Every database, the roles, the whole secrets volume. |

## What a backup set from `backup-nightly.sh` holds

| File | Content |
|---|---|
| `medicuria-<stamp>-<database>.dump.enc` | One per database: `pg_dump` custom format, encrypted. |
| `medicuria-<stamp>-globals.sql.enc` | Roles and memberships (no passwords), encrypted. |
| `medicuria-<stamp>-secrets.tar.gz.enc` | The whole secrets volume (section 3), owners stored as numbers, encrypted. |
| `medicuria-<stamp>-documents.tar.gz.enc` | Images and attachments, encrypted. |
| `medicuria-<stamp>-settings.env.enc` | The installation settings (`/opt/medicuria/hospital.env` or `MEDICURIA_HOSPITAL_ENV`), encrypted, when that file exists. |
| `medicuria-<stamp>-databases.txt` | The database names. Not secret, not encrypted. |
| `medicuria-<stamp>.sha256` | Checksums of all of the above. **Written only when the whole set was made and read back**: a night without this file failed. |

The script checks its own work before it writes the checksum file: every dump is decrypted and read from start to end by PostgreSQL, the number of dumps must equal the number of databases, the secrets archive must pass `gzip -t`, hold the files a restore needs and at least 20 files, and contain the patient-data key line. Any failure is a `FAIL:` line in `medicuria-backup.log` and a non-zero exit code. (A "secrets backup" of 335 bytes made by hand during an earlier deploy is the kind of silent failure this catches.)

Encryption: `openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256`, key derived from the passphrase. openssl is already on the server and in the images; no new tool is installed. This mode keeps the content secret but does not by itself detect tampering; the checksum file detects damage, not a deliberate change by someone who can also rewrite the checksum file. Keep copies of the sets where the server cannot change them.

### Opening a file by hand

```bash
export MEDICURIA_BACKUP_PASSPHRASE="$(head -n 1 /path/to/passphrase-file)"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <medicuria-<stamp>-globals.sql.enc | head
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <medicuria-<stamp>-secrets.tar.gz.enc | tar -tzf - | head
unset MEDICURIA_BACKUP_PASSPHRASE
```

### Proving the databases restore

`MEDICURIA_BACKUP_PASSPHRASE_FILE=/path/to/passphrase-file restore-drill.sh /path/to/medicuria-<stamp>.sha256` restores every dump into a throw-away database server, with roles, owners and grants, and checks that the secrets archive opens. It refuses a set without the globals export, the database list or (for an encrypted set) the secrets archive, and fails when a listed database has no dump. Sets written before 12 December 2026 (not encrypted) are still accepted.

### Bringing a whole server back (**not yet run on a real machine**)

`restore-server.sh /path/to/medicuria-<stamp>.sha256` does the full sequence on an empty machine: keys and passwords, roles, every database with owners and rights, images and attachments, services. `--check` only verifies that the set is complete and opens. It leaves `init/db-init.sh` out, which is for a new hospital only. `deploy/synthetic/tests/full_restore_rehearsal.sh` proves the sequence on a throw-away machine (installation, backup, loss, restore, comparison), and `.github/workflows/server-restore-rehearsal.yml` runs it there; no run is recorded yet. Steps for the person on duty: `docs/deployment-manager/operations/RUNBOOK.md`. Rehearse it on a spare machine and record the time.

### Restoring the secrets volume by hand

On a rebuilt server, before the stack is started for the first time, into a new and empty secrets volume:

```bash
docker volume create --label com.docker.compose.project=medicuria-synthetic --label com.docker.compose.volume=secrets medicuria-synthetic_secrets
export MEDICURIA_BACKUP_PASSPHRASE="$(head -n 1 /path/to/passphrase-file)"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <medicuria-<stamp>-secrets.tar.gz.enc \
  | docker run --rm -i --network none --user 0:0 -v medicuria-synthetic_secrets:/vol/secrets --entrypoint tar \
      postgres:18.6@sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42 --numeric-owner -C /vol -xzpf -
unset MEDICURIA_BACKUP_PASSPHRASE
```

The restored volume carries the marker `.done`, so `init/secrets.sh` keeps it and generates nothing new. Then the database server is started, the roles come from the globals export, each login role gets its password from `db/role_passwords` and `db/backup_roles`, and each database is restored from its dump, as `restore-drill.sh` does into its scratch server. `restore-server.sh` does all of this. **gap**: it has not been run end to end on a spare machine.
