# Commission audit relay source coverage

Use `medicuriactl audit-relay verify` before commissioning the relay and after changes to facility scopes, source readers, or the running worker configuration. It compares the site's approved set with the active configuration, the worker's loaded registry, and the stream rows returned by its existing `status` command.

## Inputs

| Input | Source |
| --- | --- |
| `--approved-config` | The version of the relay configuration independently approved for this installation. Obtain it from hospital change control. A copy of the current pod's configuration cannot establish which sources should be present. |
| `--relay-config` | The running worker's configuration at `MEDICURIA_AUDIT_RELAY_CONFIG`. |
| `--source-registry` | The registry selected by `MEDICURIA_AUDIT_RELAY_SOURCES` in that same worker and release. |
| Standard input | Fresh JSON output from the running worker’s normal `status` command. |

The two configuration inputs need only `scopes[].cell`, `scopes[].facility`, and `sources[].key`. The registry input needs only `sources[].key`. Use approved local projections containing just those fields. The verifier ignores unrelated fields and does not open any password, client credential, or signing-key path. The status report includes only approved scope and source identifiers for gaps. A count represents any unexpected scopes. Keep installation inputs and output within the site's evidence boundary.

The M34 worker applies every declared source to each of its configured cell/facility pairs. If the hospital commissions separate worker instances with different source coverage, verify each instance separately against its own approved configuration. Supported sources present only in the image's registry add no expectation. The command rejects an empty approved set. Each input is bounded to 16 MiB and the approved configuration supports up to 65,536 source/scope pairs.

## Connect new sources on a running installation

`secrets.sh` and `db-init.sh` run once per installation, so a release that adds a source needs these steps, in this order. `deploy/release/deploy.sh` does all of them.

1. Apply the migrations of audit-core (V008 local sealing, V009 activity log) and of the services that own the sources; run `identity-init`.
2. `docker compose ... --profile workers run --rm --no-deps audit-relay-authority` with the new relay image: prints the read-only grants.
3. `docker compose ... --profile workers run --rm --no-deps audit-links-init`: applies the grants, also in the staff sign-in and identity databases, and rewrites only the list of sources in `relay.json`. Safe to repeat. A source it cannot connect is named and stays visible on the technical health page.
4. Recreate `audit-core`, wait until it is healthy, then recreate `audit-relay`.

With local sealing on (the default), records that waited for an outside proof are sent again by themselves within five minutes and every stream continues in its own order. The relay sends at most `MEDICURIA_AUDIT_RELAY_DELIVERIES_PER_SECOND` records (default 25, about 34,000 in half an hour); the `status` command reads unhealthy until records older than 15 minutes are through. `SELECT source_key, waiting, last_error FROM medicuria_audit.relay_sources` shows the progress.

## Run the check

Using the site's existing authorized process access, run `java -jar /app/app.jar status` with the running worker's environment, mounted trust settings and projected files. The deployment's normal status probe supplies those JVM options. Capture its standard output and record its exit code. Use the same pod revision to obtain the active configuration and source registry. A nonzero worker status already requires investigation.

```sh
medicuriactl audit-relay verify \
  --approved-config approved-scopes-and-sources.json \
  --relay-config running-scopes-and-sources.json \
  --source-registry running-source-keys.json \
  --json < relay-status.json
```

Exit 0 means `COVERAGE_OBSERVED`. Each approved pair is configured, mapped and represented by one stream row with no explicit block. An observed stream with zero pending, awaiting, blocked and delivered entries counts in `observedWithNoDeliveries`. The verifier does not require a hospital to generate events simply to prove a stream exists.

Exit 3 means a commissioning gap. The report names each approved pair missing from configuration, registry or persisted stream status. Old persisted rows cannot satisfy a source removed from the active configuration. Extra active sources, extra active scopes and out-of-scope returned rows also block the check. Rows for retired source keys inside an approved scope are counted separately, preserving historical evidence. Exit 1 means an unreadable, malformed, oversized or internally inconsistent input.

## Source polling and operational acceptance

The live M34 status command evaluates each active source and scope using durable timestamps. An empty source becomes healthy after a successful scoped read. A failed read, missing first poll, future success time, expired poll or blocked delivery makes the live check fail. Configure the site-approved positive `maxSourcePollSeconds` value in relay configuration. Its default is 900 seconds. The separate `maxUndeliveredSeconds` governs delivery backlog age. After restoring a reader, allow one successful pass and rerun live status.

The commissioning command checks the approved inventory against the active configuration and a captured status report. Its `sourcePollFreshness: UNVERIFIED` refers to this detached report. Run the live status command for current poll and backlog checks. Keep the independent attestation and site release decisions with their authorities.

## Reproduce with disposable data

Build the CLI with the repository's Go toolchain and package `services/audit-relay` with Java 25. Install Python's `psycopg` and `cryptography` and obtain the PostgreSQL 18.6 server binaries. Run under an operating-system user allowed to initialize an unprivileged PostgreSQL cluster. The test creates a private temporary database on loopback and generates its own credentials.

```sh
python tools/deployment-manager/tests/audit_relay_commissioning_pg.py \
  --cli /path/to/medicuriactl --java /path/to/java \
  --relay-jar services/audit-relay/target/audit-relay-0.1.0-SNAPSHOT.jar \
  --pg-bin /path/to/postgresql-18.6/bin
```
