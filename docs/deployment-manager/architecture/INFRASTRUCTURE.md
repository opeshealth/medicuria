# SEDM infrastructure integration

Baseline source is the production chart at `deploy/production/chart/medicuria`. SEDM preserves that chart, its ExternalSecret references, image digest validation, default-deny network policies, clinical activation gates, restricted runtime identities and privileged migration hooks. The clinical workstation register remains the authority for the existing 261 screens. Infrastructure management is a separate administrative surface.

```mermaid
flowchart TD
  Operator[Authorized hospital IT operator] --> SEDM[Local SEDM management endpoint]
  SEDM --> Plan[Fingerprint-bound plan and durable journal]
  Plan --> Approval[Explicit operation approval]
  Approval --> Agent[Allow-listed execution adapters]
  Agent --> Ansible[Approved host provisioning]
  Agent --> Helm[Existing production Helm chart]
  Helm --> Cell[Single hospital cell]
  Cell --> Identity[Local approved OIDC authority]
  Cell --> Keys[Local managed KMS or HSM]
  Cell --> PG[PostgreSQL 18.6]
  PG --> IndependentBackup[Independent encrypted backup storage]
```

## Existing components reused

| Concern | Existing source | SEDM relationship |
|---|---|---|
| Application orchestration | `deploy/production/chart/medicuria` | Render and validate approved values before an explicitly authorized installation |
| DB role provisioning | `deploy/production/images/migrator/provision.sh` | Chart-controlled provisioning with separate runtime and migrator roles |
| Migrations | `deploy/production/images/migrator/migrate.sh` | Preserve migration checksum ledger and advisory lock |
| Encrypted backup and PITR | `tools/m40_*`, `deploy/production/BACKUP_RESTORE_RUNBOOK.md` | Keep existing M40 tooling and evidence contracts |
| Clinical key custody | `deploy/production/KMS_PROVIDER_INTERFACE.md` | Require a compatible managed provider and active/retired key availability |
| Production authorization | `registers/acceptance/`, Issue #71 | Installation cannot approve clinical or institutional release |

The identity database still requires its independently reviewed DBA application process. The existing production deployment documentation records that it has no ordered migration manifest. SEDM cannot silently treat an unordered or quarantined SQL file as an approved migration.

## Profiles and dependency decisions

`deploy/profiles/profiles.json` records the five requested candidate topologies. Minimum counts are validation prerequisites. They do not establish hardware capacity, an RPO/RTO, node health or a production support matrix. Size storage, memory, backup retention, imaging and concurrency through the architecture workload manifest and actual tests.

Ubuntu Server 24.04 LTS x86-64 is the initial host-baseline candidate. The provisioning controller is exactly pinned to `ansible-core==2.19.3` for reproducible engineering evaluation. No extra Ansible collections are imported. Its security support and a current compatible patch must be reviewed for site qualification. This pin is not a recommendation to install an unreviewed controller on a hospital server. Ubuntu's published lifecycle and Ansible's published maintenance policy are the supplier references. [Ubuntu lifecycle](https://ubuntu.com/about/release-cycle) · [Ansible maintenance](https://docs.ansible.com/projects/ansible/latest/reference_appendices/release_and_maintenance.html) · [Pinned controller metadata](https://pypi.org/pypi/ansible-core/2.19.3/json)

The package manifest supplies exact OS package versions and SHA-256 digests from an independently approved signed offline bundle. Kubernetes, container runtime, CNI, External Secrets Operator, ingress, local registry and database HA packages must be selected together and locked by the site release manifest. SEDM introduces no floating `latest` images or automatic network installation. The repository stable-stack register is an input requiring compatibility verification, not evidence that each proposed version has been installed.

K3s, Patroni, etcd, HAProxy, pgBackRest and hardware exporters remain explicit integration decisions until package selection, support, topology and live compatibility tests are supplied. Existing M40 backup capabilities are reused. No second backup authority or key custody provider is fabricated by provisioning templates.

## Threat model and trust boundaries

| Threat | Required control | Residual gate |
|---|---|---|
| Arbitrary host command injection | Allow-listed adapters and argument arrays, no shell API, validated paths | Review each privileged adapter before enabling it |
| Malicious or replaced offline package | Independent release signature verification, per-file SHA-256, reject links/traversal, compare package name/version before `dpkg` | Package maintainer scripts execute as root and require trusted supply-chain review |
| Stolen bootstrap access | Restricted listener, short-lived credential, bounded secure session, CSRF, commissioning lock | Host administrator still controls the process and its files |
| Wrong hospital or node | Plan-bound deployment identity, node inventory and kube context | Verify physical node identity and network custody before mutation |
| Runtime DB privilege escalation | Keep chart runtime roles NOSUPERUSER/NOBYPASSRLS/non-owner and FORCE RLS tests | Privileged migrator custody and PostgreSQL administrator review |
| Split-brain database | Quorum, positive fencing evidence and measured lag policy | No promotion based only on loss of reachability |
| Secret or patient information in support bundle | Allow-listed diagnostic fields, redact secrets, no SQL exports or arbitrary log inclusion | Independent disclosure review before external support transfer |
| Invalid backup treated as recovery | Restore to isolated environment, reconcile keys/objects/audit/external effects | Actual restore drill and operational acceptance |
| Installer bypasses clinical restrictions | Preserve Issue #71 and acceptance registers, fail closed on missing authority | Authorized independent clinical/security/operational decisions |

Infrastructure roles confer no access to clinical records. Host/root, hypervisor and key-custodian powers are operational trust boundaries that application RBAC cannot make harmless. Their custody, monitoring and separation require hospital approval.

## Qualification boundaries

The local package verifier proves only byte integrity against a supplied manifest. Unit tests prove parsing, bounds and failure behavior. Ansible syntax/check-mode output proves only what that execution actually inspects. A rendered Helm chart proves chart construction. Hospital readiness requires the real Linux baseline, cluster, restricted PostgreSQL roles, local identity, KMS, backup restore, failure injection and egress-blocked workflows described in the master requirement.
