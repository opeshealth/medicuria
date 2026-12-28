# SEDM candidate packaging

The assembler packages existing built artifacts into a new directory. It does not provision a host, start application services, apply SQL or produce a hospital production authorization.

The payload retains the existing production chart layout, candidate topology profiles, local provisioning sources, exact tracked database SQL, current source-derived deployment inventory and built management UI. Quarantined SQL remains visible to the deployment review gate. A release authority must independently establish that deployed migration images correspond to the reviewed source inventory.

## Build an unsigned engineering candidate

Build with the pinned Go 1.27.4 toolchain and standalone UI lockfile. Build from an export of the commit made with `git -c core.autocrlf=false archive`, never from a Windows working folder: changed line endings change the signed hashes, and the assembler refuses them.

```sh
cd tools/deployment-manager
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath \
  -ldflags='-s -w -buildid=' -o bin/medicuriactl ./cmd/medicuriactl
cd ../../apps/deployment-manager
npm ci --ignore-scripts --workspaces=false
npm test
npm run build
cd ../..
python tools/deployment-manager/packaging/assemble.py --root . \
  --binary tools/deployment-manager/bin/medicuriactl \
  --ui-dist apps/deployment-manager/dist \
  --output /staging/sedm-engineering-candidate --release engineering-COMMIT
```

The output directory must be new and outside the source input directories. The assembler checks the Linux amd64 ELF header, reads actual Go dependency build metadata, reads installed UI package versions, runs the existing source inventory scanner and copies an explicit set of deployment sources. It refuses unexpected input types and symlinks. It never reads local credentials or `.env` files.

```text
candidate/
  payload/
    medicuria-deployment-manager-linux-amd64
    apps/deployment-manager/dist/
    tools/deployment-manager/schemas/
    deploy/production/chart/medicuria/
    deploy/profiles/
    deploy/provisioning/
    services/<existing-service>/db/<existing-sql>
    medicuria-deployment-inventory.json
    medicuria-software-bill-of-materials.json
    RELEASE_STATUS.json
    README.md
  medicuria-deployment-manifest.json
  medicuria-deployment-manager-checksums.txt
```

The CycloneDX 1.6 SBOM identifies actual compiled Go dependencies and installed UI package versions. `RELEASE_STATUS.json` records source commit, dirty-tree status, UI version differences, payload limits and remaining acceptance gates. A metadata-only npm audit does not certify an assembled payload. Third-party licence notices, dependency security review and complete transitive component provenance remain release-authority review requirements.

The checksum file covers the copied payload and manifest. The manifest records file hashes, sizes and executable intent. Identical input bytes and metadata produce identical manifest/checksum bytes. This contract has automated fixture tests. Reproducibility of separate complete upstream application builds remains independently testable.

## Include an offline OS package set

Supply `--os-packages /staging/approved-debs --os-package-manifest /secure/site/packages.json` to the assembler when the release authority has selected the OS packages. The same arguments are available in the synthetic signing and import exercise. Use the existing provisioning manifest, with each approved file name, package name, version and SHA-256 in dependency order. The release operator supplies the complete set and its supplier provenance.

The assembler stages the listed files in `payload/offline/os-packages/` and preserves the exact manifest bytes as `manifest.json`. It checks the source and the copied package hashes before publishing the candidate. The payload's software bill of materials records each declared Debian package name, version and hash. `RELEASE_STATUS.json` records the manifest digest and count.

After importing the bundle with the approved public key, verify the restored bytes using the existing provisioning verifier:

```sh
python3 deploy/provisioning/validate_local_packages.py /staging/imported/offline/os-packages /staging/imported/offline/os-packages/manifest.json
```

The host playbook separately checks package identity and installed versions. Hardware, dependency completeness and disconnected installation require a target rehearsal.

## Explicit signing

An authority may supply an existing Ed25519 PKCS8 private key to the existing `medicuriactl offline bundle build` adapter through the assembler. No key is generated or embedded.

```sh
python tools/deployment-manager/packaging/assemble.py --root . \
  --binary tools/deployment-manager/bin/medicuriactl \
  --ui-dist apps/deployment-manager/dist \
  --output /staging/new-candidate --release APPROVED_RELEASE \
  --sign-with-cli /trusted/medicuriactl --signing-key /custodied/release-key.pem \
  --bundle /staging/medicuria-offline-bundle.tar.zst
```

The signing key must remain outside the candidate directory. Signing uses the actual CLI's archive builder. The Go signer writes public `<bundle>.manifest.json` and `<bundle>.signature` sidecars. The assembler checks those metadata bytes against every candidate artifact, copies the detached signature and authoritative manifest, and refreshes checksums. Python does not decompress the archive or read private key material. `SIGNING_STATUS.json` distinguishes explicit artifact signing from production authorization. Unsigned candidates omit signature files.

The distribution supports the requested `.tar.zst` format and existing `.tar.gz` packages. The pinned Zstandard codec, limits and executed tests are documented in `ZSTD.md`. On Windows, the assembler records Linux binary executable intent. Final executable modes must be verified on the target operating system. Linux CI is the candidate packaging platform.

## Synthetic signing and import exercise

`signed_candidate_smoke.py` explicitly generates a temporary synthetic Ed25519 test key, assembles an actual candidate, invokes the Go signer with `.tar.zst`, imports through the trusted public test key and compares restored artifact hashes and post-signing checksums. It verifies that signing keys were excluded and that production authorization remains false. It never starts infrastructure or installs services.

```sh
python tools/deployment-manager/packaging/signed_candidate_smoke.py \
  --execute-synthetic-signing --root . --go /verified/go/bin/go \
  --cli tools/deployment-manager/bin/medicuriactl \
  --binary tools/deployment-manager/bin/medicuria-deployment-manager-linux-amd64 \
  --ui-dist apps/deployment-manager/dist
```

## CI evidence

`.github/workflows/sedm-ci.yml` runs native Linux and Windows Go tests and vet, Linux race checks, inventory/package/provisioning/Redfish tests, real Helm lint/render/security tests, Ansible syntax validation, disposable PostgreSQL 18.6 restricted-role migration/RLS tests, the existing physical backup/WAL recovery harness, locked UI build/tests and a real management-server browser workflow using synthetic settings.

The workflow uploads unsigned engineering candidates and browser diagnostics. A workflow file in source is a planned check until its exact commit has an actual successful run. No CI workflow can supply independent clinical or hospital commissioning approvals.

Pinned Helm 3.22.1 Linux archive SHA-256 is `896cf63684a42a723d61c980369d6e588330927deb13676ca0d85006dd6da0ea`. It was obtained from the supplier's checksum endpoint. [Official checksum](https://get.helm.sh/helm-v3.22.1-linux-amd64.tar.gz.sha256sum)

Go 1.27.4 is the pinned SEDM toolchain, independently selected for this CLI. Application Java, Spring Boot, PostgreSQL and web versions retain their existing platform authorities. [Official Go downloads](https://go.dev/dl/)

## Incomplete distribution requirements

The candidate does not yet contain a fully qualified OS package repository, Kubernetes distribution/binaries, all OCI images and extensions, identity/KMS provider payloads, local registry, observability stack, complete licence notices or independent signing custody records. Real offline installation, offline upgrades, HA/fencing, restore acceptance and hospital commissioning remain required. The status files retain these gates explicitly.
