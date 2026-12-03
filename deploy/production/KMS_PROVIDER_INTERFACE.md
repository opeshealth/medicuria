# Pluggable KMS provider

clinical-core holds its AES-256 data keys through `org.medicuria.production.ClinicalKmsProvider`. The base production image requires a separately supplied managed provider. An optional managed-transit adapter now has source and tests in `tools/deployment-manager/kms-adapter/`; its site qualification, local KMS deployment and custody decision remain required. Without an accepted provider, `MEDICURIA_DEPLOYMENT_PROFILE=production` refuses to start (`kms_provider_unavailable` or `kms_provider_not_production_grade`) and exits 78 before binding a port.

## Contract

```java
public interface ClinicalKmsProvider {
  SecretKey resolve(String keyId);   // unwrapped AES-256 data key; throws if unknown, disabled or unreachable; never null
  boolean productionGrade();         // false for anything holding key material outside a managed KMS/HSM
  interface Factory { String name(); ClinicalKmsProvider create(Map<String,String> environment); }
}
```

An adapter must:

- Register its `Factory` through `META-INF/services/org.medicuria.production.ClinicalKmsProvider$Factory`.
- Return `true` from `productionGrade()` only if key material is custodied by a managed KMS or HSM.
- Fail with an exception, not a substitute key, when the KMS cannot answer.
- Resolve the active and retired key ids. `KmsKeyResolver` checks them at start.
- Not log key material or credentials.

`NonProductionFileKmsProvider` (`file-nonprod`) is refused by the production profile and rejected by the chart.

## Installing an adapter

Build a derived image and use its digest as `clinicalCore.image`:

```dockerfile
FROM <production clinical-core image>@sha256:<digest>
COPY --chown=10001:10001 my-kms-adapter.jar /app/kms/
```

`/app/kms/*` is on the classpath of `Dockerfile.production`.

## Chart inputs

| Value | Variable | Note |
| --- | --- | --- |
| `kms.provider` | `MEDICURIA_KMS_PROVIDER` | The adapter's `Factory.name()` |
| `kms.longitudinalKeyId` | `MEDICURIA_KMS_LONGITUDINAL_KEY_ID` | Required |
| `kms.triageKeyId` | `MEDICURIA_KMS_TRIAGE_KEY_ID` | Required |
| `kms.fingerprintKeyId` | `MEDICURIA_KMS_FINGERPRINT_KEY_ID` | Required |
| `kms.quarantineKeyId` | `MEDICURIA_KMS_QUARANTINE_KEY_ID` | Required |
| `kms.retiredKeyIds` | `MEDICURIA_KMS_RETIRED_KEY_IDS` | Comma-separated; still decryptable |
| `kms.providerSettings` | `MEDICURIA_KMS_*` | Non-secret adapter settings |
| `kms.providerSecretKeys` | `MEDICURIA_KMS_*` | Adapter credentials, from `<prefix>/clinical-core/kms/<lowercased name>` |
| `kms.cidrs`, `kms.port` | - | KMS egress |

Key ids match `[A-Za-z0-9._:/-]{1,128}`. Optional `MEDICURIA_KMS_PATIENT_ATTRIBUTE_KEY_ID` and `MEDICURIA_KMS_PATIENT_LOOKUP_KEY_ID` are read by the composition root and are not yet surfaced by the chart.

Backup encryption has its own KMS path (`tools/m40_kms_data_key.py`); see [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md).

## File-only managed provider credentials

The chart supports optional `kms.providerFiles` entries. Each has `name` matching `MEDICURIA_KMS_*_FILE`, a unique lowercase `fileName`, and optional `binary: true` for base64-encoded store payloads such as a PKCS12 client keystore. The existing external secret store supplies each value under `<pathPrefix>/clinical-core/kms/<lowercased environment name>`.

Files are projected read-only under `/run/medicuria/kms` with mode `0440`, within the existing clinical workload security context. Mounting the directory preserves Kubernetes Secret rotation. Subpath mounts are deliberately avoided. The managed-transit adapter requires explicit `MEDICURIA_KMS_TRANSIT_PROJECTED_ROOT=/run/medicuria/kms` for this root-owned, protected projection boundary. Its default file policy remains private regular files.

```yaml
kms:
  providerFiles:
    - name: MEDICURIA_KMS_TRANSIT_TOKEN_FILE
      fileName: transit-token
    - name: MEDICURIA_KMS_TRANSIT_CLIENT_KEYSTORE_FILE
      fileName: client-keystore
      binary: true
```

Supply the remaining provider files and settings described by the adapter guide. This example contains references only. It does not supply a live endpoint, credential or approval. Revalidate projection ownership and rotation on the intended cluster before acceptance.

The current domain resolver caches resolved keys indefinitely. Provider conformance alone cannot prove revocation or fail-closed behavior for already cached domain keys. The responsible domain owner must approve key lifetime/cache policy and any interface adjustment for nonextractable HSM keys before deployment.
