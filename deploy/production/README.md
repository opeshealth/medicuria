# Medicuria production deployment assets

The Helm chart defines the services, web tier, migration jobs and network policies for one hospital cell. Engineering evidence covers chart rendering, manifest checks and selected recovery tooling on disposable infrastructure. A hospital installation, its identity and key providers, and its recovery objectives still require site verification. **Hospital production release is denied.** [Current deployment status](../../docs/program/STATUS.md) · [Chart and operations evidence](../../docs/deployment-manager/operations/evidence.json)

| Document | Purpose |
| --- | --- |
| [REQUIRED_INPUTS.md](REQUIRED_INPUTS.md) | Everything a deployer must supply |
| [KMS_PROVIDER_INTERFACE.md](KMS_PROVIDER_INTERFACE.md) | How a real key custody adapter plugs in |
| [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md) | Backup and restore procedure |
| [oidc/mobile_clients.template](oidc/mobile_clients.template) | Template, not enabled: the two public PKCE clients of the staff and patient apps for the live issuer. [Mobile live configuration](../../docs/deployment/MOBILE_APPS_LIVE_CONFIGURATION.md) |

## Images

| Image | Build |
| --- | --- |
| Spring services | `docker build services/<name>` (nutrition-core and referrals-core: context `services`, `-f <name>/Dockerfile`) |
| clinical-core | `docker build -f services/clinical-core/Dockerfile.production services/clinical-core`, then a derived image with the KMS adapter. `services/clinical-core/Dockerfile` stays the synthetic image |
| web | `docker build -f apps/web/Dockerfile .` |
| migrator | `docker build -f deploy/production/images/migrator/Dockerfile .` |

The repository includes Dockerfiles for `insurance-core`, `specialty-core`, `analytics-feed` and `audit-relay`. Each defaults to disabled. Commissioning an optional image requires its scanned digest and the corresponding service authority or source-reader grants. [Chart defaults](chart/medicuria/values.yaml)

The Spring `ENTRYPOINT` sources `/run/medicuria/service.env` only when that file exists, so `deploy/synthetic` keeps working and production takes its settings from the pod environment.

## Posture

- Non-root, read-only root filesystem, no capabilities, seccomp RuntimeDefault, resource limits, no service-account token. `tests/check_chart.py` asserts this over rendered output.
- A default-deny policy, plus one policy per workload. Traffic enters only from the ingress controller; egress is DNS, the database, the OIDC issuer and the edge. Label the namespace `pod-security.kubernetes.io/enforce: restricted`.
- The chart creates no `Secret`. Each is an `ExternalSecret` read from `<secretStore.pathPrefix>/...`. This requires the External Secrets Operator.
- Each service connects as its own NOSUPERUSER, NOBYPASSRLS, non-owner runtime role. Migrations run as a separate per-service migrator role, in pre-install and pre-upgrade hooks, and the admin-credential secret is removed on success.
- Issue #71 modules (M07-M15, M17-M20, M36) are off by default. Enabling one takes a written authorization reference, which the chart cannot verify.
- Demo login cannot be enabled: the chart has no setting for `MEDICURIA_ALLOW_DEMO_SESSIONS` or its siblings, offers no free-form environment, and the values schema rejects unknown keys. Staff login stays 503 until `web.identity.enabled`.

### Placement and the distributed profile

- Every service, clinical-core and web has its own database (`medicuria_<db>`) with its own migrator and runtime roles, its own NetworkPolicy, and a PodDisruptionBudget (`maxUnavailable: 1`) when it runs two or more replicas. Replicas spread over zones (`placement.zoneTopologyKey`).
- `deploymentProfile: standalone` (default) prefers to place replicas of one service on different nodes. `distributed` requires it (`placement.nodeTopologyKey`), refuses to render a service with fewer than two replicas, and is the only profile that allows the M39 cell fleet. The cluster needs at least as many schedulable nodes as the largest replica count, or the extra replicas stay pending.
- All service databases still live on the one PostgreSQL server named by `database.host`; the chart has no per-service database host. Spreading databases over several servers needs a separate provision step per server and is not built.
- Single-replica workers (grant sync, nutrition delivery, analytics feed, audit relay) get no budget: one would block every node drain.

### Database upgrades

Each service migration job holds one PostgreSQL session advisory lock from ledger initialization through the last file. It checks each stored SHA-256 under that lock. Each pending file, its runtime-role check and its receipt commit in the same transaction. After an interruption, rerun the job against the same service database with the same reviewed SQL. A changed checksum stops the job and requires investigation against the signed release artifact.

Migration files contain transactional PostgreSQL SQL. A single outer `BEGIN;` and `COMMIT;` pair is supported. Client commands and operations that require a separate transaction are refused. The production job reads immutable image files and uses its writable `/tmp` mount to stage its plan.

Run `python deploy/production/tests/sedm_migrator_pg18.py --execute-disposable` from the repository root to exercise concurrent first installation, receipt rollback, ownership checks, restricted-role isolation and replay on an isolated PostgreSQL 18.6 container. Add `--all-services` to provision the full chart inventory twice, then verify first installation, receipt counts and replay for each database.

## Validate

```sh
helm lint chart/medicuria -f chart/medicuria/ci/render-values.yaml
helm template rel chart/medicuria -n medicuria -f chart/medicuria/ci/render-values.yaml > /tmp/out.yaml
kubeconform -strict -summary -ignore-missing-schemas -kubernetes-version 1.31.0 /tmp/out.yaml
python3 tests/check_chart.py /tmp/out.yaml
```

`ci/render-values.yaml` uses `.invalid` hosts and zero digests and exists only for rendering. kubeconform skips ExternalSecret (no bundled schema).

## Known gaps

- A real cluster, KMS adapter, IdP, edge, database and secret store have never been used with this chart. Probes, resource figures and hook ordering are unproven on a cluster.
- The jobs do not apply the identity database (`services/identity/db`, marked for DBA review). A DBA applies it in the order of `services/identity/db/MANIFEST.sha256` with `commissioning/identity_db_apply.sh`, which checks every checksum first. Until a DBA has, clinical-core refuses to start (`roster_unavailable`) and staff login stays 503.
- Apply `services/identity/db/hospital_role_profiles_v1.sql` after `workforce_grant_admin_v1.sql`, as the same owner. It installs no profile. An administrator with approval authority adds and edits the profiles of the facility on M33-S03.
- Before deploying the web session registry integration, apply `staff_sessions_v1.sql` and `m33_screens_v1.sql` under their existing authorities. Apply `services/identity/db/m33_p03_session_registry_v1.sql` as the existing restricted, non-login M33 session registry owner. It grants only the existing P03 session runtime three fixed operations and records no bearer material. The web tier requires its hospital cell ID and expected facility ID. Roll out all web replicas together. Existing unregistered tickets must sign in again. Verify that revoking one of two sessions denies its next request while the other stays usable.
- audit-relay source-reader grants (`RelayMain source-authority`) and analytics-feed readers are generated per source and applied by an operator.
- Spring readiness shows the security chain is live, not that the database is reachable; those services ship no actuator.

The worker that copies approved and revoked M33 grants to operations-core is described in [M33 grant sync](M33_GRANT_SYNC.md). The web connections of M33 and the first administrators, who need two named people, are in [M33 connections and first administrators](M33_AUTHORITY_COMMISSIONING.md).

Nursing shift-roster commissioning, site custody and rotation are documented in [M10 published roster](M10_PUBLISHED_ROSTER.md). The M04 bed projection login and the M06, M08 and M09 peer connections are in [optional clinical connections](CLINICAL_OPTIONAL_CONNECTIONS.md).
