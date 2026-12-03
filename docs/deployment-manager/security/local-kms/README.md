# Local managed transit key adapter

The isolated Java 25 adapter implements the existing `ClinicalKmsProvider` SPI. Its factory name is `transit-managed`. It unwraps purpose-bound encrypted data-key receipts through the OpenBao/Vault transit API and returns the existing AES-256 `SecretKey` representation. The provider introduces no clinical database, identity service, clinical API or replacement key-management interface.

The provider is an optional managed-custody integration. A hospital must select and qualify its local KMS product, workload identity, CA, key recovery policy and supported version. The controlled protocol tests use generated synthetic TLS credentials and keys. Their success does not authorize deployment or establish hospital key custody.

## Build and installation

```sh
python tools/deployment-manager/kms-adapter/build.py
python -m unittest discover -s tools/deployment-manager/kms-adapter/tests -v
```

The build compiles against the real `ClinicalKmsProvider.java` source with `--release 25`. The adapter JAR includes its own classes and `ServiceLoader` registration. It excludes the clinical SPI class, test fixtures and synthetic providers. There are no third-party Java runtime dependencies.

Install the reviewed JAR in `/app/kms/` in a derived, digest-pinned production clinical image following `deploy/production/KMS_PROVIDER_INTERFACE.md`. The existing production image already includes `/app/kms/*` on its classpath. Use `kms.provider: transit-managed`. No domain source or production chart is modified by this increment.

The existing KMS chart contract exposes environment settings and secret values. This adapter additionally needs the approved credential and receipt files mounted with the required custody permissions. File paths in environment settings do not create or mount those files automatically.

When using SEDM's `providerFiles` chart extension, map approved external-store references into a dedicated read-only Secret volume and set the environment paths in the table below. The projected-root setting must point to that exact mount. The deployment must validate its concrete Secret permissions and `fsGroup` before commissioning. Helm rendering alone does not prove that the kubelet projection and KMS service are correctly configured.

## Configuration

| Setting | Required value |
| --- | --- |
| `MEDICURIA_KMS_TRANSIT_ENDPOINT` | Exact HTTPS origin of the approved local transit service, with no user information, query or fragment |
| `MEDICURIA_KMS_TRANSIT_MOUNT` | Optional single-segment transit mount, default `transit` |
| `MEDICURIA_KMS_TRANSIT_CA_FILE` | Absolute path to the approved PEM CA certificate bundle |
| `MEDICURIA_KMS_TRANSIT_CLIENT_KEYSTORE_FILE` | Absolute path to a PKCS12 workload mTLS key store |
| `MEDICURIA_KMS_TRANSIT_CLIENT_PASSWORD_FILE` | Absolute path to the PKCS12 password file |
| `MEDICURIA_KMS_TRANSIT_TOKEN_FILE` | Absolute path to the scoped provider token file |
| `MEDICURIA_KMS_TRANSIT_RECEIPTS_FILE` | Absolute path to immutable versioned encrypted-DEK receipts |
| `MEDICURIA_KMS_TRANSIT_PROJECTED_ROOT` | Optional explicitly approved Linux Kubernetes Secret-volume mount root |

Files must be bounded, regular, non-symlink files. POSIX permissions must exclude group and other access. Windows explicit access grants must be limited to the file owner. The deployment must enforce equivalent parent-directory custody. Do not include private keys, tokens, key-store passwords, plaintext DEKs or receipt files in source-control archives or support bundles.

Kubernetes projected Secret volumes are a separate explicit custody mode. Set `MEDICURIA_KMS_TRANSIT_PROJECTED_ROOT` to the approved read-only mounted Secret directory. References must remain lexically and after real-path resolution inside that mount. Payloads and ancestors must be Linux UID0-owned with no group/other write access. Payloads must have no owner-write or other-read permission, permitting `0440` with the application's authorized `fsGroup`. This permits kubelet's atomic `..data` symlinks without admitting arbitrary symlinks or group-writable credential files. Mount the whole Secret volume, avoiding `subPath`, so token re-reading observes projected rotation. The adapter re-loads TLS material and receipts only at provider construction; those changes require a reviewed application restart.

The receipt format is UTF-8, one exact application key ID per line. Blank lines and lines beginning `#` are ignored. Duplicate IDs and malformed entries are refused.

```text
# Illustrative shape only. Supply real opaque provider receipts through approved custody.
clinical/longitudinal/v1=clinical-key|vault:v1:OPAQUE_BASE64_RECEIPT
```

The illustrative placeholder is intentionally unusable. Real ciphertext must satisfy the provider protocol and integrity checks. The exact key ID is encoded as the transit derivation context. A receipt created for one ID cannot be resolved as a different purpose or version.

On every `resolve`, the adapter reads the current token file, verifies transit-key metadata and decrypts through the managed service. The transit key must be derived `aes256-gcm96`, nonexportable and have plaintext backup disabled. HTTP, redirects, proxies, untrusted TLS, missing mTLS, unknown IDs, unauthorized calls, failed provider responses, malformed/duplicate JSON, oversized responses and non-32-byte plaintext are refused. Requests use bounded connection and operation deadlines. No HTTP body, plaintext key or credential appears in an exception message or log.

## Restricted workload policy

Provision workload authentication and authorization through the institution's approved KMS administration process. A narrowly scoped policy for the configured wrapping key permits metadata read and decrypt only.

```hcl
path "transit/keys/clinical-key" {
  capabilities = ["read"]
}
path "transit/decrypt/clinical-key" {
  capabilities = ["update"]
}
```

The clinical workload receives no key-create, export, key-delete, policy-management or root-token capability. Token issuance, expiration, renewal and revocation belong to the approved provider identity configuration. The adapter re-reads its token reference for rotation. It does not issue or renew tokens itself.

## Generation, rotation and recovery

An independently authorized KMS administrator creates a derived nonexportable AES-256 wrapping key and configures audit retention before issuing receipts. Generate a wrapped-only data key using the provider's `datakey/wrapped` endpoint with `bits=256` and the Base64 encoding of the exact application key ID as context. Persist only the opaque ciphertext in the approved receipt store. This avoids exposing the generated DEK to the administration process.

Data-key rotation creates a new immutable application key ID and a new wrapped DEK receipt. Review the active-key configuration change and retain explicitly permitted retired IDs for existing records and retained backups. Wrapping-key rotation and `rewrap` can update receipt wrapping without changing the underlying DEK or its application key ID. Neither operation may silently remove recoverability of historical data.

Provider snapshots, seal/unseal material, HSM wrapping-key recovery, mTLS identities, receipt inventories and audit records require the institution's independent custody and disaster-recovery policy. Never treat an untested KMS snapshot as recoverable. Rehearse recovery in an isolated environment and verify the existing encrypted records and backup scope before approving a production recovery procedure.

## Domain cache integration gate

`KmsKeyResolver` currently caches resolved keys indefinitely. This adapter has no key cache, and each direct `resolve` can deny a revoked token or provider outage. Those checks do not retroactively deny a key already cached by the clinical resolver. The domain owner and security authority must approve cache lifetime, revocation semantics, outage policy and rotation deployment before claiming whole-application KMS fail-closed behavior.

The current SPI also requires extractable AES-256 bytes in application memory. A nonextractable HSM key cannot be returned directly through that interface. This adapter keeps the wrapping key in managed transit custody and unwraps DEKs into application memory, which needs explicit institutional approval. An all-cryptography-in-HSM design requires an approved domain-interface change.

## Executed integration evidence

`acceptance.json` records the exact commands, supplier digests, current source hashes and artifact digest. Three Java build/protocol test functions passed, including byte-identical two-build JAR checks. All JAR timestamps use the fixed UTC value `2020-01-01T00:00:00Z` on the pinned Java 25 toolchain.

The actual OpenBao 2.7.3 managed-transit integration passed with generated synthetic credentials. The Java adapter resolved a provider-generated AES-256 DEK over verified mTLS, refused a revoked scoped workload token and verified the provider's HMAC-protected audit path. Provider, administrator client and Java client ran on a dedicated internal Docker network with no published host ports or external egress. The harness uses supported declarative audit configuration with raw logging disabled. It cleans its dedicated server, credential volume and network.

```sh
python tools/deployment-manager/kms-adapter/tests/projected_secret_docker.py --execute-disposable
python tools/deployment-manager/kms-adapter/tests/live_openbao.py --execute-disposable \
  --image ghcr.io/openbao/openbao@sha256:ba4b133eb9586630024e71a617e66f37f29cc3534cdd46a6233e098ceded8dc9
```

The provider test uses ephemeral in-memory storage. Durable institutional custody, recovery, quorum, failover and the clinical resolver's cache policy remain unqualified. No production credentials or patient data are used. [OpenBao declarative audit configuration](https://openbao.org/docs/2.5.x/configuration/audit/)

## Supplier protocol references

The implementation uses the documented read-key, decrypt, derived context, wrapped data-key and rewrap protocol. OpenBao and Vault use the `vault:vN:` transit ciphertext envelope. The exact provider version and security review remain deployment inputs. [OpenBao transit API](https://openbao.org/docs/next/api/secret/transit/) · [Vault transit API](https://developer.hashicorp.com/vault/api-docs/secret/transit) · [OpenBao release history](https://github.com/openbao/openbao/releases)
