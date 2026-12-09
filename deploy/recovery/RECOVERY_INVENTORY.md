# Recovery inventory

What "the system" is for recovery: everything that must come back, where it lives, and how it is backed up today. Written for the independent review of 9 December 2026 (report 01, R1 and R2). Read with [RESTORE_SEQUENCE.md](RESTORE_SEQUENCE.md) and `deploy/production/BACKUP_RESTORE_RUNBOOK.md`.

A row marked **gap** has no tested recovery path. Closing a gap needs its owner's decision; this file records it, it does not close it.

## 1. Databases (PostgreSQL 18.6)

| Item | Synthetic stack | Backed up by | Status |
|---|---|---|---|
| Every service database created by `deploy/synthetic/init/db-init.sh` (22 M40 targets over 21 databases) | `*_synthetic_test` | `backup-nightly.sh` (every database on the primary) and the M40 targets in `deploy/synthetic/backup/targets.yml` | Archives exist. A full restore with owners and grants has not yet been shown to pass. |
| Staff sign-in: staff IDs, password and PIN hashes (argon2id, no separate pepper), lockout state, sign-in audit | `signin_synthetic_test`, schema `medicuria_signin`, created by `init/staff-signin-init.sh` | `backup-nightly.sh`; M40 target `staff-signin` (added 9 December 2026) | Target added; restore not yet witnessed. Its migration ledger is `signin_migrations`, not `medicuria_migrator.applied`: the runbook's step 6 check does not fit it. |
| `restore_*` databases | empty restore targets | not backed up (by design) | Recreated by `db-init.sh` from the targets file. |
| `medicuria_*_fence` schemas | cell write fence | not M40 targets (by design) | Commissioning sets them per database; never restored from a backup. |

The guard `BackupTargetsContextTest.everyDatabaseOfTheStackIsATargetOrARecordedExclusion` fails the build when an init script creates a database that is neither a target nor a recorded exclusion.

## 2. Cluster globals

| Item | Backed up by | Status |
|---|---|---|
| Roles, role attributes (NOBYPASSRLS, NOINHERIT and so on), memberships, role settings | `backup-nightly.sh` writes `medicuria-<stamp>-globals.sql` with `pg_dumpall --globals-only --no-role-passwords` | Added 9 December 2026. No passwords: after a restore every login role needs its password set from the secret store (section 3). |
| Grants and row-level security policies | inside each database dump; restored with owners and grants by `restore-drill.sh` once the roles exist | Drill changed 9 December 2026; not yet run against a real set. |

## 3. Secrets and signing keys (secrets volume, written by `init/secrets.sh` and `init/staff-signin-init.sh`)

| Item | Path in the secrets volume | Status |
|---|---|---|
| Database administrator and per-service role passwords | `db/postgres_password`, `db/role_passwords` | **gap**: not backed up. Procedure to regenerate and reset role passwords is not written. |
| Token-signing private key | `issuer/signing.pk8` (copy of `probe/signing.pk8`) | **gap**: not backed up. Regenerating it signs every staff member out; acceptable only if the procedure says so. |
| TLS keystores and trust store | `issuer/tls.p12`, `tls-edge/tls.p12`, `*/truststore.p12` | **gap**: not backed up. |
| Staff sign-in database password and redeem secret shared with the issuer | `staff-signin/service.env`, `issuer/staff_signin_redeem_secret` | **gap**: not backed up; the two must be restored or regenerated together. |
| Audit relay signing key | `audit-relay/signing.pk8` | **gap**: not backed up. |
| M40 backup logins and the facility backup key | `reliability-core/backup/*` | **gap**: the key that decrypts M40 archives must be held off-host. |

## 4. Identity issuer configuration

| Item | Path | Status |
|---|---|---|
| Issuer address, staff sign-in public and internal addresses | `issuer/issuer_url`, `issuer/staff_signin_url`, `issuer/staff_signin_internal_url` | **gap**: rebuilt by the init scripts from compose settings; not captured with a backup set. |
| Persona file (synthetic only) and demo-persona switch | `issuer/personas.txt`, `issuer/demo_personas` | Synthetic only; not a production item. |
| Production identity design | `deploy/production` has no staff sign-in | **gap**: the identity owner (M33) decides which design goes live. |

## 5. Other stores and release identity

| Item | Status |
|---|---|
| Object and document stores (attachments, imaging, printables) | **gap**: no inventory row recorded yet; each owner adds theirs. |
| Chart values and image digests of the running release | Images carry `org.opencontainers.image.revision` only once PR G lands; record the deployed digests with each backup set. |

## What a backup set from `backup-nightly.sh` holds

`medicuria-<stamp>-<database>.dump` for every database, `medicuria-<stamp>-globals.sql`, `medicuria-<stamp>-databases.txt` and the checksum manifest `medicuria-<stamp>.sha256` covering all of them. `restore-drill.sh` refuses a set without the globals export or the database list, and fails when a listed database has no dump.
