# Verify the commissioned identity database

From a trusted operator host with this repository, Node.js and `psql` (libpq 16 or later), run the following before enabling workforce sign-in or clinical traffic. Repeat after database grants, identity schemas, database failover or credential rotation change.

1. Have the site DBA identify the approved identity database primary and the database principals actually mounted in the web and clinical deployments. Use the replay, staff-session, audit and clinical grant-feed credentials in that order. The site DBA owns provisioning and the site identity owner confirms the deployment mapping.
2. On the trusted host, set up four private libpq service aliases pointing to that same primary, each using its corresponding deployed login. Supply the approved hostname, port, database, trusted CA via `sslrootcert`, and the existing private password file or protected client key. Set `PGSERVICEFILE` and, for password authentication, `PGPASSFILE` in the operator environment. Protect these files using OS permissions.
3. Substitute the four aliases and approved lower-case hospital-cell UUID. The arguments below are placeholders. Capture the JSON and exit status in the site's controlled evidence store with the tested Git SHA or release digest and reviewer.

```sh
node deploy/production/preflight/identity-db.mjs REPLAY_ALIAS SESSION_ALIAS AUDIT_ALIAS ROSTER_ALIAS CELL_UUID
```

Real aliases must begin with a lower-case letter and use only lower-case letters, digits, hyphens and underscores. The probe enforces TLS hostname verification, a short timeout, PostgreSQL 18.6 and read-only transactions. Exit 0 means all reported checks passed. Exit 1 means the site should investigate the failed check before enabling these paths.

| Finding | What to check |
| --- | --- |
| `invalid_arguments` | Four distinct aliases in the required order and a lower-case UUID. |
| `connection_role_or_query_unavailable` | Client installation, network, trusted CA/hostname, credential, SET-role membership and access to required relations. Connection diagnostics stay on the operator host. |
| `database_version_or_transport` | Exact PostgreSQL 18.6 server, TLS 1.2/1.3 and a read-only transaction. |
| `primary_required` | The connected server is in recovery. Resolve the approved primary through the site’s failover and routing procedure. |
| `principal_or_membership`, `role_verification` | Dedicated login and expected restricted capability role, SET-only membership, and schema/database create permissions. |
| `relation_grants` | Table and column grants on the three P03 runtime tables and two M33 feed relations. Check both login and effective role and remove unexpected grants through the DBA's change process. |
| `web_policies`, `feed_policy` | FORCE RLS, expected policy predicates and the security-invoker workforce feed. Compare with the existing identity SQL. |
| `unverified`, `unverified_or_different` | A required observation failed or the four connections did not reach the same database on one server instance. Use the current primary and repeat after failover. |

This checks deployed database authority. The roster query binds the cell setting and resolves the actual clinical projection with zero rows requested. It never reads staff records, evaluates a staff member's grant, changes authority or applies migrations. Site commissioning still requires an approved identity provider, live workforce-grant and revocation checks, real authenticated clinical acceptance cases, appropriate backups and the responsible reviewers' release decision. Reconcile the aliases and cell with deployment custody records: the probe cannot establish their provenance.

The M33 grant sync worker has its own read-only check of both of its logins: `workforce_grant_sync_main.mjs check`. See [M33 grant sync](../M33_GRANT_SYNC.md). The two web logins of the M33 screens have `m33_web_check.mjs`. See [M33 connections and first administrators](../M33_AUTHORITY_COMMISSIONING.md).

For private regression, place PostgreSQL 18.6 `initdb` and `pg_ctl`, `psql`, `openssl`, Node.js and Python 3.10+ on PATH. Run `python deploy/production/tests/test_identity_db_commissioning.py` as an unprivileged OS user. The suite creates and stops an isolated temporary TLS database on loopback, runs the repository P03/M33 SQL and removes its temporary inputs.
