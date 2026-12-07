# Offline package, lab candidate `lab-2026.12.07-ffbc2cb17`

This is an engineering candidate. It is **not** a release and is **not** approved for a hospital. It was built and verified on a developer computer. It has never been installed on a server.

## Identity

| Item | Value |
|---|---|
| File | `medicuria-sedm-offline-lab-2026.12.07-ffbc2cb17.tar.gz` |
| Size | 84,966,144 bytes (81.0 MiB), 89.9 MiB unpacked, 627 files |
| SHA-256 | `b9be32c0c14ac2d4297b118f6924f52a295341757455b3266b8060dbaa5d01a1` |
| Source commit | `ffbc2cb17d959436aaea244ac2d236bbcf878b3b`, working tree clean, built from an LF checkout |
| Signature | Ed25519 over the SHA-256 manifest, **disposable LAB-ONLY key**. The release authority key is not held by this repository, so this is not a production signature |
| Target | Ubuntu Server 24.04 LTS, x86-64, air-gapped single-server profile |
| Hardware | Any compatible x86-64 server: HPE ProLiant, Dell PowerEdge, Lenovo ThinkSystem, Supermicro, Cisco, Fujitsu, white-box servers and virtual machines. The vendor never decides compatibility (unit tested). HPE ProLiant Gen11 is only the first qualification target |

## Contents

| Component | Files | Size |
|---|---|---|
| Ubuntu 24.04 offline packages, exact versions with SHA-256 (chrony, ca-certificates, curl, jq, openssl, python3, ansible-core, openssh-server, rsync, ufw, logrotate, sudo and their 171-package dependency closure) | 172 | 72.3 MiB |
| `medicuriactl` deployment manager, static Linux x86-64, Go 1.27.4, source revision embedded | 1 | 13.0 MiB |
| Database migration source (reviewed before use, never applied automatically) | 413 | 2.1 MiB |
| Management UI (built from the lockfile, with font licences) | 7 | 1.5 MiB |
| Source inventory, SBOM (CycloneDX), release status | 3 | 0.7 MiB |
| Production Helm chart, profiles, Ansible provisioning, schemas | 30 | 0.2 MiB |

## Not in this package, and why

The package cannot install the hospital system yet. Missing:

- **Application images.** The repository has a production entry point and production Dockerfile for **one** service only (clinical-core). The other 23 services and the web application have only test-only synthetic images, which must not be shipped as production. The production chart has empty image fields for all of them. Creating production entry points for those services is engineering work that needs the owning module teams.
- Kubernetes distribution (for example k3s) and its offline images.
- PostgreSQL 18.6 image or packages, and the migrator image.
- A local sign-in provider with MFA, the secret-store operator, durable key custody, monitoring and backup tools.
- Production signing key, licence and dependency security review, and Issue #71 clinical release authorization.

## Verification evidence

All commands ran in containers with the network disabled and no repository present.

| Check | Result |
|---|---|
| `offline bundle import` with the lab trust key from an empty directory | PASS, `VERIFIED_AND_IMPORTED` |
| `offline bundle verify` of the imported bytes against the signed manifest | PASS |
| One byte changed in a copy of the bundle | PASS (refused): `offline signature verification failed before payload extraction` |
| Bundle checked against a different key | PASS (refused): same message, nothing extracted |
| Package builder refuses CRLF scripts and configuration | PASS, unit tested |
| Go vet and unit tests, Python packaging tests | PASS |
| Clean offline install on Ubuntu 24.04 | **NOT RUN** (no 16 GB machine yet) |
| Second computer signs in after reboot | **NOT RUN** |
| Backup and restore on a separate machine | **NOT RUN** |
| Offline upgrade with interruption | **NOT RUN** |
| Three-node high availability | **BLOCKED** (needs three nodes) |

## First technician commands (runs today, changes nothing on the server)

```sh
sha256sum medicuria-sedm-offline-lab-2026.12.07-ffbc2cb17.tar.gz
# expected: b9be32c0c14ac2d4297b118f6924f52a295341757455b3266b8060dbaa5d01a1
tar -xzOf medicuria-sedm-offline-lab-2026.12.07-ffbc2cb17.tar.gz medicuria-deployment-manager-linux-amd64 > medicuriactl && chmod +x medicuriactl
./medicuriactl offline bundle import --bundle medicuria-sedm-offline-lab-2026.12.07-ffbc2cb17.tar.gz --output /opt/medicuria/release --key LAB-ONLY-trust.pub
./medicuriactl doctor
```

`doctor` reports `hardwareCompatibility` for any server. Installing the application is not available in this candidate.

## Guide / Guide (EN, FR)

EN. Check the checksum, import the bundle with the trust key you were given, then run `doctor`. Stop if any step says it failed. Do not install anything from a bundle whose signature check fails.

FR. Vérifiez la somme de contrôle, importez le paquet avec la clé de confiance qui vous a été remise, puis lancez `doctor`. Arrêtez-vous si une étape signale un échec. N'installez rien depuis un paquet dont la signature n'est pas vérifiée.
