# Medicuria Enterprise Deployment Manager

The Medicuria Enterprise Deployment Manager (SEDM) is a local administration service designed for one standalone hospital installation. It extends the existing production Helm chart, scoped migration tooling and M40 recovery tools. Run it separately from the workforce Docker demo. [Installation, release and backup](../spec/09-operations.md)

The local service and React interface support persistent wizard drafts, signed offline packaging, operation planning and a bounded Helm execution engine. A lab operator can build the tools and evaluate these operations today. Clean-server installation, the complete offline payload, production administrator federation, failover and facility commissioning remain open. [What is not built and not proven](../spec/12-not-built-not-proven.md)

The command is `medicuriactl`. A fresh installation creates its own private operation and signing state.

## Build and run

The portable CLI uses Go 1.27.4, with timezone data embedded for offline Windows/Linux operation. Its dependencies are pinned in `tools/deployment-manager/go.mod` and `go.sum`. The interface reuses the repository's React, TypeScript, Lucide and Next build tooling.

```sh
cd tools/deployment-manager
go test ./...
go build -trimpath -o bin/medicuriactl ./cmd/medicuriactl
cd ../../apps/deployment-manager
npm run build
cd ../..
tools/deployment-manager/bin/medicuriactl serve --root . --state-dir /secure/sedm-state
```

The listener defaults to `127.0.0.1:8765`. SEDM writes a one-use bootstrap credential into a private file named on stderr. The credential expires after ten minutes. It establishes a fifteen-minute HttpOnly, SameSite=Strict session, with CSRF verification for mutations. Retrieve the credential locally as the owning OS administrator. Never place it in URLs, Git, screenshots or support bundles. The bootstrap service is intended for restricted local setup. Production administrator federation/MFA and post-commissioning administration require the approved identity integration.

The management interface has twenty installation stages and twenty-two operational sections. Each section displays reported data and explicit missing evidence. The configuration editor saves drafts through the management service, survives service/browser restarts, and rejects stale overwrites with HTTP 409. Credentials have separate secret-store references. Draft persistence requires syntactically valid JSON and accepts incomplete deployment fields.

## CLI examples

```sh
medicuriactl version --json
medicuriactl doctor --json
medicuriactl inventory --root . --json
medicuriactl preflight --root . --config hospital.json --json
medicuriactl plan --root . --config hospital.json --state-dir /secure/sedm-state
medicuriactl status --state-dir /secure/sedm-state --json
medicuriactl install --operation OPERATION_ID --root . --state-dir /secure/sedm-state --authorize-host-changes
medicuriactl diagnostics --json
medicuriactl support bundle --output sanitized-support.json
medicuriactl acceptance status --json
```

`--dry-run` on installation creates a saved plan. Executing a plan additionally requires explicit host-change authorization, an independent operation-bound signed approval, a separately trusted signed release manifest, exact values/manifest checksums and the existing chart's required production inputs. The local web server requires `--authorize-host-changes` at startup before it permits execution requests. Confirmation text in the browser cannot establish approval authority.

The initial implementation executes only the fixed Helm/kubectl installation steps. Command families that need unimplemented recovery, node-management or provider adapters return an explicit error. They never substitute a successful no-op. The section "Still open" below names these gaps.

Check expected audit sources against active worker configuration and scoped runtime status before commissioning a relay. [Audit relay source coverage](operations/AUDIT_RELAY_COVERAGE.md)

## Approval and trust

The private state directory holds `release-trust.pub`, an independently supplied Ed25519 PKIX PEM public key, and `approval-authority.json`, containing the separate approving actor and PKIX PEM public key. Approval files are named `<operation-id>.approval`. They bind the operation ID, immutable plan digest, configuration fingerprint, independent approver and expiry of at most one hour.

```sh
medicuriactl approval sign --state-dir /secure/sedm-state --operation OPERATION_ID \
  --approver APPROVED_ACTOR --key /custodied/approval-signing-key.pem \
  --output /secure/sedm-state/OPERATION_ID.approval
```

Use approved local key custody and a separately controlled approving identity. Private signing keys are supplied explicitly and never generated as implicit trust roots. Runtime state is owner-only, uses an OS process lock, atomic file replacement, file synchronization, configuration/plan digests and chained checkpoint records. Unknown outcomes during a mutating step require an independently reviewed recovery plan. SEDM does not automatically roll application images back after potentially irreversible migration hooks.

## Offline packages

```sh
medicuriactl offline bundle build --input approved-release-directory \
  --bundle medicuria-offline-bundle.tar.zst --key /custodied/release-signing-key.pem --release RELEASE
medicuriactl offline bundle import --bundle medicuria-offline-bundle.tar.zst \
  --output /staging/new-release --key /trusted/release-public-key.pem
medicuriactl offline bundle verify --root /staging/new-release \
  --manifest /staging/new-release/medicuria-deployment-manifest.json --key /trusted/release-public-key.pem
```

Packages support deterministic Zstandard/tar and gzip/tar, with an Ed25519-signed SHA-256 manifest. The complete approved OS/Kubernetes/image/provider payload remains pending. Import authenticates the manifest before extracting payload, bounds decompression and declared sizes, checks the compression footer and every artifact hash, then publishes a new private staging directory. Traversal, symlinks, duplicates, device paths and unsigned extras are refused. Package signatures establish artifact authenticity and integrity. Hospital production authorization follows its separate acceptance process.

## Still open

- The whole path from an empty server to a running hospital, with operating system, Kubernetes and application.
- Taking a node out of service, failover and going back.
- Recovery of backups, stored files, keys and sign-in as one operation, and its schedule.
- The complete offline package: operating system, Kubernetes, images, key provider and monitoring.
- Sign-in of administrators through the hospital's own provider, with a second step.
- The connection to the facility settings screens, and more alerts.
- Trials of the five profiles: installation, upgrade, failure and load.

## Operating guides

Inventory, architecture, provisioning, hardware, security and operating guides are in the adjacent subdirectories. The existing `deploy/production/REQUIRED_INPUTS.md`, `KMS_PROVIDER_INTERFACE.md` and `BACKUP_RESTORE_RUNBOOK.md` remain deployment contracts.

The repository's quarantined migrations require independent review. SEDM currently blocks automated installation when such files are present. Production KMS custody, local OIDC/MFA, real-cluster installation, failure-domain tests, offline rehearsals and institutional approvals remain explicit acceptance gates.
