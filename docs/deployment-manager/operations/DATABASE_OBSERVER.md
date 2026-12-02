# Read-only PostgreSQL observation

SEDM observes an administrator-provisioned libpq service through `ObserveDatabase(ctx, service, kind)`. The supported views are `database status`, `database verify` and `database replication`. The service name must match `^[a-z][a-z0-9_-]{0,62}$`.

The caller supplies a service reference, with connection details and credential custody managed in the approved local PostgreSQL service/password configuration. The observer accepts neither a connection URL nor arbitrary SQL. It never returns passwords, connection error text, role names, client addresses, SQL statement text, replication slot names or application rows.

## Connection boundary

The fixed `psql` invocation disables startup files and password prompts. Explicit connection settings require hostname-verified TLS, a five-second connection timeout, a read-only transaction default, a five-second statement timeout and a one-second lock timeout. Child execution has a fifteen-second deadline and a 64 KiB stdout limit. Provider stderr is discarded because libpq, authentication plugins or the remote server can include connection details in an error.

Use an independently provisioned restricted login. SEDM does not create or elevate it. A service file must reference the correct hospital database and trusted CA. Protect local service/password files through the applicable OS permissions and administrator custody policy. Application credentials must remain separate from migration/provisioning credentials.

## Reported scope

The query reads fixed PostgreSQL catalog and statistics fields. It reports the current database connection only.

- PostgreSQL version number, read-only state, actual current TLS and recovery state.
- Current login privilege restrictions, privileged role membership count and ownership of the database, application schemas and application tables.
- Counts of application tables with missing RLS or FORCE RLS.
- Optional aggregate replication peer counts and observed write/flush/replay lag.

Application-table counts cover ordinary and partitioned relations in the existing `medicuria` / `medicuria_*` schema namespace. The separate `medicuria_migrator` checksum ledger is excluded from the application RLS count. The observer never changes that ledger or applies SQL migrations.

Security failures produce `BLOCKED`. An absent application schema produces `NO_DATA`. Replication values remain `null` when the login lacks independently provisioned monitoring visibility or PostgreSQL has no observed lag sample. That outcome is reported as `UNVERIFIED` or `UNKNOWN`, rather than a fabricated zero-lag result. Peer counts are read only when `pg_monitor` membership establishes visibility. That membership itself never authorizes failover.

`productionAuthorized`, `clinicalReleaseAuthorized`, `failoverAuthorized` and `rowIsolationNegativeTestsExecuted` remain false where present. A catalog check cannot prove policy correctness for every hospital cell, every runtime role, clinical workload capacity, replicated durability or independent commissioning.

## Executed engineering verification

The seven unit-test functions cover the fixed command contract, service/command rejection, fourteen privilege/TLS/version/RLS negative variants, unknown replication data, malformed/oversized/trailing output and bounded provider failures. They ran successfully on Go 1.27.4. The real-service test is opt-in and is explicitly skipped when no isolated test service is supplied.

A separate reproducible Docker test ran successfully against the official PostgreSQL 18.6 image digest `sha256:e3d24f6906d0760bf4da0dae872415391ededefad23fd471c47dc53b0ddf3c42`. It generated a local TLS certificate at runtime, connected with `sslmode=verify-full` as a NOSUPERUSER/NOBYPASSRLS/non-owner login, and observed a real table with RLS and FORCE RLS enabled. PostgreSQL storage and credentials existed only in disposable container temporary storage. The container had no egress and published no ports. The real observation test passed.

From the Go module directory, build and run the isolated test explicitly.

```sh
GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go test -c -o bin/sedm-db-linux.test ./internal/sedm
SEDM_DATABASE_DOCKER_TEST=1 go test ./internal/sedm -run '^TestDatabaseObserverDisposableTLSPostgreSQL$' -count=1 -v
```

On Windows, set the same variables through PowerShell and remove `GOOS`/`GOARCH` before invoking the host test runner. `SEDM_DATABASE_TEST_SERVICE` is reserved for the child real-service test. Tests generate synthetic credentials and data, use a unique container name, and clean their dedicated container after completion or timeout.

No live hospital database, standby server, failover, production TLS authority or full application transaction was exercised by these observer tests. Existing restricted-role and migration/PITR integration suites provide separate evidence and retain their original scope.
