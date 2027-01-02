# M33 grant sync to operations-core

`m33-grant-sync` copies the staff grants approved on M33-S03 from `medicuria_identity.workforce_grants_feed` to `medicuria_operations.workforce_grants`. A revocation arrives the same way, as an inactive row with a higher revision. operations-core reads its table on every request, so a change takes effect within one interval.

clinical-core does not use this copy. In production it reads the same feed live on every admission.

## Behaviour

- Each pass uses two logins: one reads the identity feed and one writes the operations table. They must be different, must not inherit rights and may hold only their own role. The worker checks this on every pass and uses no other authority.
- Both connections must reach a primary. A standby can lag behind a revocation. TLS always verifies the server name against `shared/db-ca-pem`.
- A row is applied only when its revision is higher. Replays change nothing and no row is deleted.
- If one facility fails, the others still receive their changes. Then the pass fails.
- A pass fails when operations holds a higher revision than the feed, for example after the identity database was restored. The log code is `feed_behind_operations`. Compare the two tables, then raise the affected grants in M33 by a new approval or revocation.
- An active operations row that the feed does not know is left alone and logged as `grant_sync_rows_not_in_feed`. Check each one: M33 cannot revoke it.
- With `grantSync.deactivateRowsNotInFeed: true` those rows are marked inactive in the same pass and logged as `grant_sync_rows_deactivated`. The revision stays the same and `source_ref` becomes `m33-sync:not-in-feed`. It acts only in a facility that has at least one feed row, and never while the feed is behind operations there. The authority function `apply_workforce_grant_feed_row` cannot do this: it needs a higher revision, and a higher revision would block the person's first M33 approval. The worker uses the column update right that the same script already gives its role. Before you turn it on, approve every service principal (for example the one used by M20) in M33, or its requests are refused.
- A row with the same revision as the feed but other permissions, times or state fails the pass with `feed_revision_conflict`. It comes from a row that was seeded by hand. The M33 decision has not taken effect there. Revoke and approve that person again in M33, which raises the revision.
- An empty feed is logged as `grant_sync_feed_empty`. It is normal only before the first approval.
- The worker exits with status 1, and its probe fails, when no pass has succeeded for `maxAgeSeconds`. Kubernetes restarts it. While it is down operations-core keeps the last copy: a grant still ends at its own shift and validity times, but a new revocation does not arrive. Alert on restarts and on an unready pod.
- Log lines carry counts, facility identifiers and codes. They carry no staff identifiers, permissions, host names or passwords.

## Settings

| Value | Default | Bounds and basis |
| --- | --- | --- |
| `grantSync.enabled` | `true` | Renders only with operations-core |
| `grantSync.intervalSeconds` | 15 | 5 to 300. Short, because it is the delay of a revocation |
| `grantSync.maxAgeSeconds` | 120 | Two intervals to 900. 900 is the longest service token life in this product |
| `grantSync.deactivateRowsNotInFeed` | `false` | Off, because a hospital may still have seeded service principals |
| `grantSync.feed.host`, `.database`, `.username` | `database.host`, none, none | Identity database and reader login |
| `grantSync.operations.username` | none | Writer login for `medicuria_operations` |
| `grantSync.clinical.username` | none | Optional login for `medicuria_clinical`. With it, ended access also closes the person's ward and professional grants. Empty: they stay open and the log says `grant_sync_clinical_not_connected` once |

These are deployment settings of one hospital cell. They are not on an admin screen, because the limit protects the revocation path.

## Commissioning

No migration is added. The existing scripts are enough, applied by a DBA in this order:

1. In the identity database: `workforce_grant_admin_v1.sql`, then `workforce_grant_feed_reader_v1.sql`.
2. The chart's provision job creates `medicuria_operations_grant_sync` as a restricted NOLOGIN role.
3. After the operations-core migrations, in `medicuria_operations` as `medicuria_operations_migrator`: `services/identity/db/operations_workforce_grants_sync_authority_v1.sql`, then `services/identity/db/operations_staff_job_holders_sync_v1.sql` (after V1323). In the identity database, `services/identity/db/staff_job_holders_feed_v1.sql` lets the sync read who holds which job. Until both are applied the grants are synchronised as before and the log says `grant_sync_job_holders_skipped`.
   That operations file also lets the sync read which jobs the hospital picked for a decision (operations V1940, V1941): apply it again on an installation that had it before. With `services/identity/db/picked_jobs_v1.sql` in the identity database the sync copies those picks there, and the administrators are told when nobody holds a picked job any more. pharmacy-core does the same for its own picks with the login of the clinical roster: `MEDICURIA_M13_STAFF_IDENTITY_DB_URL`, `_DB_USER`, `_DB_PASSWORD` and `_CELL_ID`, all four or none.
4. Create the two logins. The names are examples. Set the passwords with `\password` in `psql` and store them at `grant-sync/feed-db-password` and `grant-sync/operations-db-password`.

```sql
CREATE ROLE site_grant_feed LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_identity_grant_feed_reader TO site_grant_feed WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE medicuria_identity TO site_grant_feed;
CREATE ROLE site_grant_writer LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_operations_grant_sync TO site_grant_writer WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE medicuria_operations TO site_grant_writer;
```

5. Optional, for `grantSync.clinical.username`: create the role below in the server, then apply `services/clinical-core/db/runtime-authority/R208__m33_clinical_grant_sync_scope.sql` to `medicuria_clinical` as `medicuria_clinical_migrator`. R208 does nothing when the role is missing, so a server that was migrated before the role existed needs it once more. The password is at `grant-sync/clinical-db-password`.

```sql
CREATE ROLE medicuria_clinical_grant_sync NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE ROLE site_grant_closer LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_clinical_grant_sync TO site_grant_closer WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE medicuria_clinical TO site_grant_closer;
```

On a first installation the operations tables exist only after the migration jobs. Until step 3 is done the worker restarts. That is expected.

Run the read-only preflight with the mounted credentials. Exit 0 means that both logins, roles, grants and row policies are as expected:

```sh
kubectl exec deploy/m33-grant-sync -- node /app/services/identity/sync/workforce_grant_sync_main.mjs check
```

Then approve a grant for a test account on M33-S03, see it work in an operations screen, revoke it and see the refusal.

## Synthetic stack

With `compose.identity.yaml` the stack has an identity database and runs this worker as `m33-grant-sync`. `init/identity-init.sh` creates the two logins and applies the operations authority script. `seed.sh` still writes the grants of the built-in accounts, with `source_ref` `SYNTHETIC-ROSTER-NOT-REAL`. `MEDICURIA_GRANT_SYNC_KEEP_SOURCE_REF` names that value, so the worker leaves those rows alone and synchronises everybody else. The setting is empty in the chart: a hospital has no such rows.

Its clinical-core reads the people of the TEST-ONLY `SyntheticRoster` file first. Anybody else gets the rights of their approved jobs, read live from the identity database.

## Other authority tables without a feed

Checked 3 December 2026 by searching the repository for production writers. No service other than operations-core keeps a copy of the M33 grants. The tables that hold other authority, what stays closed while each is empty and who fills it are in [M33 connections and first administrators](M33_AUTHORITY_COMMISSIONING.md).

Two tables have an API but nothing sends to it automatically. `medicuria_schedule.roster_shifts` is filled through the M02 roster ingest. No process sends it the M24 roster. `professional_authority_grants` (M05) and `ward_staff_grants` (M04) in clinical-core are entered on their own. An M33 revocation closes them when the clinical login is set, a suspension too: after the return they are given again. Without that login they stay open, but clinical-core still refuses the person, because it reads the M33 feed live.

## Not proven

No cluster, real identity database or hospital login has run this worker.
