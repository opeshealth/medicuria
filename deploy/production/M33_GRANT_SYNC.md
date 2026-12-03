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
- An empty feed is logged as `grant_sync_feed_empty`. It is normal only before the first approval.
- The worker exits with status 1, and its probe fails, when no pass has succeeded for `maxAgeSeconds`. Kubernetes restarts it. While it is down operations-core keeps the last copy: a grant still ends at its own shift and validity times, but a new revocation does not arrive. Alert on restarts and on an unready pod.
- Log lines carry counts, facility identifiers and codes. They carry no staff identifiers, permissions, host names or passwords.

## Settings

| Value | Default | Bounds and basis |
| --- | --- | --- |
| `grantSync.enabled` | `true` | Renders only with operations-core |
| `grantSync.intervalSeconds` | 15 | 5 to 300. Short, because it is the delay of a revocation |
| `grantSync.maxAgeSeconds` | 120 | Two intervals to 900. 900 is the longest service token life in this product |
| `grantSync.feed.host`, `.database`, `.username` | `database.host`, none, none | Identity database and reader login |
| `grantSync.operations.username` | none | Writer login for `medicuria_operations` |

These are deployment settings of one hospital cell. They are not on an admin screen, because the limit protects the revocation path.

## Commissioning

No migration is added. The existing scripts are enough, applied by a DBA in this order:

1. In the identity database: `workforce_grant_admin_v1.sql`, then `workforce_grant_feed_reader_v1.sql`.
2. The chart's provision job creates `medicuria_operations_grant_sync` as a restricted NOLOGIN role.
3. After the operations-core migrations, in `medicuria_operations` as `medicuria_operations_migrator`: `services/identity/db/operations_workforce_grants_sync_authority_v1.sql`.
4. Create the two logins. The names are examples. Set the passwords with `\password` in `psql` and store them at `grant-sync/feed-db-password` and `grant-sync/operations-db-password`.

```sql
CREATE ROLE site_grant_feed LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_identity_grant_feed_reader TO site_grant_feed WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE medicuria_identity TO site_grant_feed;
CREATE ROLE site_grant_writer LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT medicuria_operations_grant_sync TO site_grant_writer WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
GRANT CONNECT ON DATABASE medicuria_operations TO site_grant_writer;
```

On a first installation the operations tables exist only after the migration jobs. Until step 3 is done the worker restarts. That is expected.

Run the read-only preflight with the mounted credentials. Exit 0 means that both logins, roles, grants and row policies are as expected:

```sh
kubectl exec deploy/m33-grant-sync -- node /app/services/identity/sync/workforce_grant_sync_main.mjs check
```

Then approve a grant for a test account on M33-S03, see it work in an operations screen, revoke it and see the refusal.

## Synthetic stack

The synthetic stack has an operations database but no identity database, so this worker does not run there. `seed.sh` writes its `workforce_grants`. Its clinical-core uses the TEST-ONLY `SyntheticRoster` file. Neither shows how a real grant or revocation behaves.

## Other authority tables without a feed

Checked 3 December 2026 by searching the repository for production writers. No service other than operations-core keeps a copy of the M33 grants. These tables hold other authority, have no writer in the product and must be filled by a DBA or an integration:

| Table | Effect while it is empty |
| --- | --- |
| `medicuria_hr.gate_authorities` | M24 gate attendance refuses |
| `medicuria_referral.authority_proofs` | M16 steps that need a proof refuse |
| `medicuria_privacy.authority_evidence` | M32 steps that need evidence refuse. The synthetic seed writes it |
| `medicuria_operations.mortuary_authority_evidence` | M27 steps that need evidence refuse |
| `medicuria_identity.admin_authorities`, `m33_authorities`, `bg_authorities`, `bg_eligible_permissions` | No administrator can act until a DBA adds the first ones |

Two tables have an API but nothing sends to it automatically. `medicuria_schedule.roster_shifts` is filled through the M02 roster ingest. No process sends it the M24 roster. `professional_authority_grants` (M05) and `ward_staff_grants` (M04) in clinical-core are entered on their own. An M33 revocation does not close them, but clinical-core still refuses the person, because it reads the M33 feed live.

## Not proven

No cluster, real identity database or hospital login has run this worker. The production chart also has no setting for the database connections of the M33 admin API (`MEDICURIA_IDENTITY_ADMIN_DATABASE_URL`, `MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL` and their CA values). Until it has, M33-S03 answers 503 in a chart installation and grants can be approved only where those are supplied another way.
