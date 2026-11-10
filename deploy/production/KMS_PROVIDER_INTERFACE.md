# Pluggable KMS provider

clinical-core holds its AES-256 data keys through `org.synqoria.production.ClinicalKmsProvider`. **No production implementation exists in this repository**, and none is provided here: it needs a KMS or HSM product, credentials and a custody decision. Without one, `SYNQORIA_DEPLOYMENT_PROFILE=production` refuses to start (`kms_provider_unavailable` or `kms_provider_not_production_grade`) and exits 78 before binding a port.

## Contract

```java
public interface ClinicalKmsProvider {
  SecretKey resolve(String keyId);   // unwrapped AES-256 data key; throws if unknown, disabled or unreachable; never null
  boolean productionGrade();         // false for anything holding key material outside a managed KMS/HSM
  interface Factory { String name(); ClinicalKmsProvider create(Map<String,String> environment); }
}
```

An adapter must:

- Register its `Factory` through `META-INF/services/org.synqoria.production.ClinicalKmsProvider$Factory`.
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
| `kms.provider` | `SYNQORIA_KMS_PROVIDER` | The adapter's `Factory.name()` |
| `kms.longitudinalKeyId` | `SYNQORIA_KMS_LONGITUDINAL_KEY_ID` | Required |
| `kms.triageKeyId` | `SYNQORIA_KMS_TRIAGE_KEY_ID` | Required |
| `kms.fingerprintKeyId` | `SYNQORIA_KMS_FINGERPRINT_KEY_ID` | Required |
| `kms.quarantineKeyId` | `SYNQORIA_KMS_QUARANTINE_KEY_ID` | Required |
| `kms.retiredKeyIds` | `SYNQORIA_KMS_RETIRED_KEY_IDS` | Comma-separated; still decryptable |
| `kms.providerSettings` | `SYNQORIA_KMS_*` | Non-secret adapter settings |
| `kms.providerSecretKeys` | `SYNQORIA_KMS_*` | Adapter credentials, from `<prefix>/clinical-core/kms/<lowercased name>` |
| `kms.cidrs`, `kms.port` | - | KMS egress |

Key ids match `[A-Za-z0-9._:/-]{1,128}`. Optional `SYNQORIA_KMS_PATIENT_ATTRIBUTE_KEY_ID` and `SYNQORIA_KMS_PATIENT_LOOKUP_KEY_ID` are read by the composition root and are not yet surfaced by the chart.

Backup encryption has its own KMS path (`tools/m40_kms_data_key.py`); see [BACKUP_RESTORE_RUNBOOK.md](BACKUP_RESTORE_RUNBOOK.md).
