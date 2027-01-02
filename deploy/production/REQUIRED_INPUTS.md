# Required inputs

None of these exist in this repository, and none may be invented. The chart refuses to render or start when a required one is missing.

## Platform

| Value | Meaning |
| --- | --- |
| Kubernetes >= 1.29 | With a NetworkPolicy-enforcing CNI and External Secrets Operator (`external-secrets.io/v1`) |
| `secretStore.name`, `secretStore.pathPrefix` | Secret store and path prefix |
| `edge.ingressClassName`, `edge.namespaceLabels`, `edge.podLabels` | Ingress controller that terminates TLS; labels used by network policies |
| `network.dnsNamespaceLabels`, `network.dnsPodLabels` | Cluster DNS, if it differs from the kube-dns convention in the defaults |
| `*.image.repository`, `*.image.digest` | Built and scanned images, by sha256 digest |
| `web.host`, `clinicalCore.host`, `services.<name>.host` | Public DNS names under the edge certificate |
| `cell.id`, `cell.tenantId`, `cell.facilityId`, `cell.facilityZone` | Cell scope: canonical UUIDs and an IANA zone. The zone is the hospital's time zone until the hospital saves its own in the administration panel; clinical-core receives it as `MEDICURIA_FACILITY_TIME_ZONE` (see `CLINICAL_OPTIONAL_CONNECTIONS.md`) |
| `facilityTime.clientIds.<analytics-core, nutrition-core or operations-core>` | Optional: the service account that reads the facility time zone from M02, with permission `m02:read`. Its secret is `m02-client-secret` in the Secret of that service |

## Database (PostgreSQL 18.6 with verified TLS)

| Value | Meaning |
| --- | --- |
| `database.host`, `database.port`, `database.adminUser`, `database.cidrs` | Server, admin login for provisioning, egress ranges |
| Identity database | Applied by a DBA from `services/identity/db`, in the order of `MANIFEST.sha256` in that folder, with `deploy/production/commissioning/identity_db_apply.sh` (it refuses a missing file or a changed checksum). No job applies it and the files stay marked for DBA review |
| `clinicalCore.roster.jdbcUrl`, `clinicalCore.roster.username` | Identity-database login that can `SET ROLE medicuria_identity_grant_feed_reader`, with `sslmode=verify-full` |
| `grantSync.feed.database`, `grantSync.feed.username`, `grantSync.operations.username` | Two separate logins of the M33 grant sync worker, plus one DBA script. Required while `grantSync.enabled` and operations-core are on (default). `intervalSeconds` (15) and `maxAgeSeconds` (120) have safe defaults. `deactivateRowsNotInFeed` is off. [Details](M33_GRANT_SYNC.md) |
| `identityProof.*` | Optional local identity proofs for M02 booking: key id and public keys. Without it, M01 refuses to issue a proof |
| `imaging.facilityIds`, `imaging.scheduling.*`, `imaging.pacs.*` | Optional M12 connections to M02 and the facility PACS; see `docs/architecture/contracts/M12_PACS_AND_SCHEDULING_INTERFACE_CONTRACT_2026-11-08.md` |

The migrator role needs the BYPASSRLS attribute, because FORCE RLS binds owners. Keep `log_statement` below `ddl` while the provision job runs.

## PostgreSQL tuning (install values, compose stacks)

Read by `deploy/synthetic/compose.yaml` (single server) and `deploy/synthetic/ha/node.sh` (failover nodes, through `compose.ha.yaml`). Set them in the environment or `live.env` before `docker compose`. Defaults suit an 8 GB host shared with the application containers; on a dedicated database server use about 25% of RAM for shared buffers and 75% for the cache size. In the failover overlay both nodes on one machine each take `MEDICURIA_PG_SHARED_BUFFERS`. `pg_stat_statements` is always preloaded and created by `init/db-init.sh` in the `postgres` database (read by the admin role only); `track_io_timing` is on.

| Variable | Default | Meaning |
| --- | --- | --- |
| `MEDICURIA_PG_SHARED_BUFFERS` | `1GB` | PostgreSQL page cache |
| `MEDICURIA_PG_EFFECTIVE_CACHE_SIZE` | `3GB` | Planner estimate of OS cache |
| `MEDICURIA_PG_WORK_MEM` | `8MB` | Per sort or hash, per query node |
| `MEDICURIA_PG_MAINTENANCE_WORK_MEM` | `256MB` | Vacuum and index builds |
| `MEDICURIA_PG_MAX_CONNECTIONS` | `200` | Must cover every service pool; same value on both failover nodes |
| `MEDICURIA_PG_RANDOM_PAGE_COST` | `1.1` | SSD storage; use `4` on spinning disks |
| `MEDICURIA_PG_EFFECTIVE_IO_CONCURRENCY` | `200` | SSD storage; use `2` on spinning disks |
| `MEDICURIA_PG_WAL_BUFFERS` | `16MB` | WAL buffer |
| `MEDICURIA_PG_LOG_MIN_DURATION_MS` | `500` | Statements slower than this are logged; `-1` turns it off. A database server set up by the hospital also needs `log_parameter_max_length = 0`, `log_parameter_max_length_on_error = 0` and `log_error_verbosity = terse`, or its log holds patient data |
| `MEDICURIA_PG_SHM_SIZE` | `1536m` | Container shared memory; keep above shared buffers |

Relay idle polling: `idlePollMaxSeconds` in the audit relay config (default 60) and the M13 feed relay config (default 20). Both poll every 5 seconds while work moves.

## Identity and governance

| Value | Meaning |
| --- | --- |
| `oidc.issuer`, `oidc.jwksUri`, `oidc.cidrs` | HTTPS issuer on the default port, JWKS under it, egress ranges |
| `oidc.jwksPins` | `kid=rfc7638-thumbprint[,...]` |
| `oidc.maxLoginAgeSeconds` | Longest token login age. The hospital session owner decides; there is no default |
| `services.<name>.oidcAudience`, `clinicalCore.oidcAudience` | One audience per service |
| `web.opsOidc.clientId` | Operations BFF client. Without it every staff route answers 503 |
| `web.m33.enabled` | M33 role approval and break-glass, on by default with `web.opsOidc.clientId`. Needs two database logins and two named operators. [Details](M33_AUTHORITY_COMMISSIONING.md) |
| `web.identity.*` | Staff sign-in, off by default. `MEDICURIA_OIDC_*` endpoints, client, API audience, redirect URI, trusted cell origin |
| `services.hr-payroll-core.governed.minRestHours` | Labour rule, supplied by HR governance |
| `services.nutrition-core.governed.allergyMaxAgeHours`, `.mealWindowMinutes` | Clinical windows, supplied by clinical governance |
| `gatedModules.<Mxx>` | `enabled` plus a written authorization reference from independent Issue #71 review |
| `bedProjection.enabled` | Optional M04 bed projection worker. Off: readiness and the bed board report `NOT_RUNNING`. [Details](CLINICAL_OPTIONAL_CONNECTIONS.md) |
| `medicationContent.*`, `bedsideDevices.*` | Optional M08 and M09 peer readers. Off: M08 and M09 refuse. `bedsideDevices.maxScanAgeSeconds` is set by clinical governance and has no default. [Details](CLINICAL_OPTIONAL_CONNECTIONS.md) |
| `laboratoryAlerts.*` | Optional M11 alert relay to M37. Needs `bedProjection`. Off: the events stay pending. [Details](CLINICAL_OPTIONAL_CONNECTIONS.md) |
| `observationContent.*`, `observationDevices.*`, `observationAlerts.*` | Optional M06 connections to M30, M36 and M37, each independent. An enabled connection that cannot answer refuses captures. [Details](CLINICAL_OPTIONAL_CONNECTIONS.md) |
| `clinicalCore.m32Provider`, `careScopeProvider`, `noteSigningCodes` | Optional; unset means those functions refuse |
| `clinicalCore.cellPlacements` | Leave empty for a standalone hospital. For a hospital in an M39 cell fleet: `route-key=epoch[,...]`, see the M39 fleet runbook. The chart passes it to every service and worker that writes hospital data |

## Issuer availability at start-up

Each service reads the issuer's OpenID Connect discovery document before it accepts traffic. If the issuer cannot be reached, its certificate is not trusted or the issuer name differs, the process exits. Kubernetes restarts the pod with its capped back-off, and the pod stays unready until discovery succeeds. No setting skips this check. Monitor every required Deployment. A ready `web` pod does not show that the services behind it are ready.

## Key custody

`kms.provider`, the four `kms.*KeyId` values, `kms.cidrs`, `kms.port`, and a derived clinical-core image. See [KMS_PROVIDER_INTERFACE.md](KMS_PROVIDER_INTERFACE.md).

## Secrets, under `<secretStore.pathPrefix>/`

| Path | Used by |
| --- | --- |
| `shared/db-admin-password` | Provision job only |
| `shared/db-ca-pem` | Database CA, all workloads and jobs |
| `shared/truststore-p12` (base64), `shared/truststore-password` | JVM trust store containing the issuer and edge CAs. The operator projects the existing password into a quoted Java argument file in the read-only trust mount. The trust volume requires named keys for the PKCS12, CA and startup inputs. ESO refuses an empty store, an empty CA and an empty or NUL-containing password. Supply the approved UTF-8 password and restart the JVM workloads after rotation. |
| `shared/edge-tls-crt`, `shared/edge-tls-key` | Edge certificate |
| `<service>/db-password` | Each enabled service, clinical-core and worker runtime role |
| `<service>/migrator-password` | Each migrator role |
| `cell-lifecycle-core/routing-key` | Fleet routing key. Only with `deploymentProfile: distributed` |
| `clinical-core/roster-db-password` | Roster login |
| `grant-sync/feed-db-password`, `grant-sync/operations-db-password` | When `grantSync.enabled` (default) with operations-core: the passwords of its two logins |
| `clinical-core/outbox-db-password` | When `bedProjection.enabled` (default): clinical-core and the provision job. The chart creates it when `bedProjection.generatePassword` is true |
| `clinical-core/m11-alerts/client-secret` | When `laboratoryAlerts.clientId` is set, instead of token files. Needs `oidc.tokenEndpoint` |
| `nutrition-delivery/writer-client-secret` | When `nutritionDelivery` is enabled: the M26 writer client. The worker gets tokens of at most 900 seconds at `oidc.tokenEndpoint` |
| `clinical-core/<m08-content, m09-devices, m06-content, m06-devices, m06-alerts, m11-alerts or m03-clearance>/<facility UUID>/token` | When the matching connection is enabled: one short-lived service token per facility |
| `clinical-core/m12-scheduling/<facility>/token`; `clinical-core/m12-pacs/<facility>/token`, `.../launch-key` | Only with `imaging` enabled: M02 reader token; PACS search bearer and RSA launch-signing key |
| `<referrals-core, privacy-core or operations-core>/evidence-issuer-db-password`, `.../evidence-signing-key` | When `evidenceIssuers.<referrals, privacy or operations>.enabled`: the password of the M16, M32 or M27 issuer login (the service and the provision job) and the Ed25519 PKCS#8 PEM that signs issued evidence. See [M33 connections](M33_AUTHORITY_COMMISSIONING.md) |
| `operations-core/m37-roster/<facility UUID>/token` | When `m37Roster.enabled`: an M02 service token (`m02:read`) per facility, so M37 role messages reach whoever is on duty |
| `clinical-core/m11-programmes/client-secret` | When `laboratoryProgrammes.enabled`: the M11 relay client. Needs `oidc.tokenEndpoint`, `bedProjection` and programmes-core |
| `insurance-core/m20-programmes/client-secret` | When `claimProgrammesRelay.enabled`: the M20 claim relay client. Needs `oidc.tokenEndpoint` and programmes-core |
| `insurance-core/m20-ledger/client-secret` | When `insuranceBillingLedger.clientId` is set: the M20 service principal on the M19 ledger |
| `programmes-core/owner-reads/<facility UUID>/<m04, m09, m11, m13, m16, m17, m19 or m20>` | When `services.programmes-core.ownerReads.enabled`: a read token per facility for each enabled owning module |
| `clinical-core/identity-proof-key` | When `identityProof.enabled`: Ed25519 PKCS#8 PEM that signs local identity proofs. Its public key goes in `identityProof.publicKeys` |
| `clinical-core/kms/<lowercased env name>` | One per `kms.providerSecretKeys` entry |
| `web/ops-oidc-client-secret` | When `web.opsOidc.clientId` is set |
| `web/identity-admin-dsn`, `web/identity-m33-screens-dsn` | When `web.opsOidc.clientId` is set and `web.m33.enabled` (default): connection strings of two separate restricted logins |
| `web/oidc-client-secret`, `web/oidc-flow-key`, `web/staff-cookie-key`, `web/staff-token-wrap-key`, `web/identity-audit-pepper`, `web/identity-replay-dsn`, `web/identity-session-dsn`, `web/identity-audit-dsn`, `web/identity-db-ca-pem`, `web/oidc-jwks-json`, `web/role-policy-json` | When `web.identity.enabled` |
| `<worker>/config-json` | Worker bootstrap configuration. The chart mounts it as `/run/medicuria/worker/config.json`. |
| `<worker>/oidc-client-secret` | Confidential service client credential, mounted as `oidc-client-secret`. |
| `<worker>/source-readers/<reader>` | Password of a separately authorized, read-only login for a source database, mounted as `source-<reader>-password`. |
| `audit-relay/signing-private-key` | Approved Ed25519 PKCS#8 PEM, mounted as `signing-private-key` only in the audit relay. |

## Services disabled by default

`insurance-core`, `specialty-core`, `analytics-feed` and `audit-relay` each have a Dockerfile under `services/<name>/`. Disabled in the chart means switched off by `enabled: false`, not that an image cannot be built. Before enabling one, build and scan its image, pin the digest and supply its credentials. Each clinical release gate stays subject to Issue #71. A Dockerfile does not prove that the pod starts with production credentials.

## Analytics feed and audit relay

Both workers are disabled by default. Build the repository worker images, scan and pin their digests. Populate each worker’s entries in the external store before enabling it. Configure `workers.<worker>.sourceReaders` with one distinct name per source login for that worker. The chart requires a nonempty list for an enabled worker. A missing provider value prevents the complete worker Secret from being created on initial provisioning. Check the ExternalSecret Ready condition before release and after rotation.

In each worker’s config, use the absolute directory `/run/medicuria/worker/` for these files:

| Configuration field | Mounted filename |
| --- | --- |
| `feedDatabase.passwordFile` or `relayDatabase.passwordFile` | `db-password` |
| `token.clientSecretFile` | `oidc-client-secret` |
| Each `sources[].passwordFile` | `source-<reader>-password` |
| `signing.privateKeyFile` (audit relay) | `signing-private-key` |

Supply the approved cell and facility scopes, HTTPS token endpoint, service client ID, destination audience and HTTPS service URL in the external configuration. Use the worker’s restricted state-database login and a dedicated reader for each approved source database. Configure every registered source required for the facility. Use JDBC `sslmode=verify-full` with `sslrootcert=/run/medicuria/trust/db-ca.pem`. Source database owners review the worker’s `source-authority KEY` output and provision the scoped read grants. The chart provisions state databases. The analytics feed needs no source identifier: people register and approve the sources on M28-S04, and the worker gets the identifier and a one-hour credential from M28 before each pass. `analyticsSourceId` in an older file is ignored. Audit governance must approve the signer key ID, register the corresponding public key and provide the independent proof attestation. Roll the worker pods after rotating file-backed credentials because the processes read them at startup.

The image provides the registry at `/app/config/feed-sources.json` for the analytics feed and `/app/config/sources.json` for the audit relay. Insurance and specialty images are available from their source Dockerfiles. Their pods receive each JVM option as a separate argument. These services and both workers read the trust-store password from the mounted Java argument file, so it never appears on a process command line. The images also support the synthetic service.env mount. Their clinical release gates remain subject to Issue #71.

## Internal signatures (optional)

Without these inputs internal signing stays off and fails closed. They are secrets, so they are mounted. Who signs what is set on screen M31-S05.

| Input | Service | Content |
| --- | --- | --- |
| `MEDICURIA_M05_ATTESTATION_KEY_FILE`, `MEDICURIA_M05_ATTESTATION_KEY_ID` | clinical-core | Path of a mounted Ed25519 PKCS#8 private key, and its id |
| `MEDICURIA_OPS_SIGNING_ATTESTATION_DIRECTORY` | operations-core | Directory of the matching public keys (SPKI). Each filename is a key id |
| `MEDICURIA_OPS_SIGNING_KEK_DIRECTORY`, `MEDICURIA_OPS_SIGNING_KEK_ID` | operations-core | Directory of base64 AES-256 wrapping keys, and the id used for new signer keys. Keep old files while any signer key uses them |

The Helm chart does not mount these yet.
