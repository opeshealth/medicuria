# Deployment guide

Keep production and synthetic environments separate. These assets do not establish deployment readiness, operational acceptance or clinical authorization.

| Existing path | Purpose |
| --- | --- |
| [production/README.md](production/README.md) | Production image build contexts, Helm validation and known integration gaps |
| [production/REQUIRED_INPUTS.md](production/REQUIRED_INPUTS.md) | Required real infrastructure and operator inputs |
| [production/BACKUP_RESTORE_RUNBOOK.md](production/BACKUP_RESTORE_RUNBOOK.md) | Backup and restore procedure |
| [production/chart/synqoria/](production/chart/synqoria/) | Existing hospital-cell Helm chart |
| [production/images/migrator/](production/images/migrator/) | Existing restricted migration image and scripts |
| [synthetic/up.sh](synthetic/up.sh) | Synthetic stack entry script |
| [synthetic/PERSONAS.md](synthetic/PERSONAS.md) | Synthetic persona documentation |
| [synthetic/e2e/up-e2e.sh](synthetic/e2e/up-e2e.sh) | Synthetic browser integration lane |

Use the exact build contexts documented in the production guide. Preserve service database paths, ordered migration manifests and existing source locations. Synthetic issuer fixtures and personas are test inputs; provision and verify approved identity and infrastructure for production separately.
