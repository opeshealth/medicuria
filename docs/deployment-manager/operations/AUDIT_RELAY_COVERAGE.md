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

The M34 status contract contains delivery and blocking counts. It has no durable time of the last successful source poll. An existing stream with a quiet backlog can still look unchanged after its source reader loses access. The verification output therefore reports `sourcePollFreshness: UNVERIFIED`. Check worker errors, approved source-reader connectivity, the normal status exit code and outstanding attestation separately. Both commands are required for this commissioning procedure.

The M34 owner and hospital operations own the remaining health contract. Persist a successful/failed poll outcome per cell, facility and commissioned source (including successful empty reads), expose it through status, and agree a freshness interval with the site. A commissioning test should cover an omitted reader, a newly initialized stream without a successful poll, a reachable empty stream, a revoked reader, recovery after a restart and pending independent attestation. Engineering evidence must preserve hospital approval gates.

## Reproduce with disposable data

Build the CLI with the repository's Go toolchain and package `services/audit-relay` with Java 25. Install Python's `psycopg` and `cryptography` and obtain the PostgreSQL 18.6 server binaries. Run under an operating-system user allowed to initialize an unprivileged PostgreSQL cluster. The test creates a private temporary database on loopback and generates its own credentials.

```sh
python tools/deployment-manager/tests/audit_relay_commissioning_pg.py \
  --cli /path/to/medicuriactl --java /path/to/java \
  --relay-jar services/audit-relay/target/audit-relay-0.1.0-SNAPSHOT.jar \
  --pg-bin /path/to/postgresql-18.6/bin
```
