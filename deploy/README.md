# Deployment guide

The desktop Docker installation is available for a synthetic walkthrough. The deployment manager and hospital-cell chart are available for engineering evaluation. Hospital production release is denied. The [dated readiness report](../docs/program/STATUS.md) identifies the installed and reviewed builds, workflow evidence and outstanding approvals.

## Open the installed desktop demo

On the configured demo computer, open the [workforce login](https://web-synthetic.test:13443/login) and choose a synthetic role. The hostname must resolve to the local TLS edge and the browser must trust the local demo certificate authority. The address is local to that setup. Workforce pages apply the role, facility and active-shift grants for the selected identity.

To verify the running web build on that desktop, use the following read-only commands.

```sh
docker ps -a --filter name=medicuria-local --format "{{.Names}} {{.Status}}"
docker exec medicuria-local-web-1 cat /app/apps/web/.next/BUILD_ID
```

Compare the build ID to the [readiness report](../docs/program/STATUS.md) before presenting recent changes. Health checks and a successful sign-in cover different parts of the system. A healthy web container can hide services that have stopped. The following read-only command checks every required service and initializer, and exits 0 only when all are ready. Set `MEDICURIA_SYNTHETIC_PROJECT` if the Compose project has another name.

```sh
bash deploy/synthetic/readiness.sh
```

A service that starts before its issuer is reachable exits, and Docker starts it again until the issuer answers (`restart: unless-stopped`). Issuer verification is never skipped. If the command still lists the service, start the issuer first; the service then follows by itself. A container that somebody stopped by hand stays stopped: run `docker start` on it.

## Choose an installation path

| Purpose | Entry point |
| --- | --- |
| Install a hospital on its own server | [install-hospital.sh](synthetic/install-hospital.sh), step by step in [INSTALL-HOSPITAL.md](../docs/deployment-manager/operations/INSTALL-HOSPITAL.md). Daily work and what to do when something breaks, English and French: [RUNBOOK.md](../docs/deployment-manager/operations/RUNBOOK.md) |
| Create a disposable synthetic stack | The [synthetic bootstrap](synthetic/up.sh) starts the synthetic Compose project and **keeps a stack that already exists**. It deletes the project's volumes (database, secrets, backups) only when `MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything` is set, and on the live stack only with a second confirmation ([recovery inventory](recovery/RECOVERY_INVENTORY.md), section 6). Use a disposable project with synthetic data. [Synthetic personas](synthetic/PERSONAS.md) |
| Evaluate the deployment manager | Build the Go CLI and React console and start the local management service. Its URL, bootstrap procedure and testable operations are in the [manager guide](../docs/deployment-manager/README.md). |
| Prepare a hospital site | Use the [required inputs](production/REQUIRED_INPUTS.md) to plan site infrastructure, identity, key custody, backup and recovery. The [production guide](production/README.md) documents image and chart validation. |

## Deployment assets

| Existing path | Purpose |
| --- | --- |
| [production/README.md](production/README.md) | Production image build contexts, Helm validation and known integration gaps |
| [production/REQUIRED_INPUTS.md](production/REQUIRED_INPUTS.md) | Required real infrastructure and operator inputs |
| [production/BACKUP_RESTORE_RUNBOOK.md](production/BACKUP_RESTORE_RUNBOOK.md) | Backup and restore procedure |
| [production/chart/medicuria/](production/chart/medicuria/) | Existing hospital-cell Helm chart |
| [production/images/migrator/](production/images/migrator/) | Existing restricted migration image and scripts |
| [synthetic/up.sh](synthetic/up.sh) | Synthetic stack entry script |
| [synthetic/PERSONAS.md](synthetic/PERSONAS.md) | Synthetic persona documentation |
| [synthetic/e2e/up-e2e.sh](synthetic/e2e/up-e2e.sh) | Synthetic browser integration lane |

Use the exact build contexts documented in the production guide. Preserve service database paths, ordered migration manifests and existing source locations. Synthetic issuer fixtures and personas are test inputs; provision and verify approved identity and infrastructure for production separately.
