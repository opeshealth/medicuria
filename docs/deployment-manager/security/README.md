# SEDM identity and key-custody integration

SEDM bootstrap uses a restricted local administrative listener and a short-lived credential. The existing P03 implementation remains the hospital identity authority. The bootstrap session requires separate deployment security qualification before operational use. The source probe below verifies only the existing KMS service-provider interface.

## Existing interfaces

- `services/clinical-core/src/main/java/org/medicuria/production/ClinicalKmsProvider.java` defines `resolve(keyId)`, `productionGrade()` and a `ServiceLoader` factory.
- `KmsKeyResolver.java` requires an extractable AES-256 encoding and caches each resolved key for the life of that resolver.
- `deploy/production/KMS_PROVIDER_INTERFACE.md` defines factory registration and digest-pinned derived-image installation under `/app/kms`.
- `tools/m40_kms_data_key.py` handles the existing AWS KMS backup key path. Its cloud ARN contract does not provide disconnected local clinical key custody.
- P03 uses `apps/web/lib/oidc-deployment-config.mjs`, `oidc-token-introspection.mjs`, `oidc-workforce-grants.mjs`, `oidc-session-reauthorization.mjs` and `oidc-reauthorize-or-revoke.mjs`. Introspection, session revocation and independent grant revision checks remain authoritative.

## Local custody design and approval boundary

A hospital-selected local managed KMS can supply an adapter implementing the existing SPI in a derived clinical-core image. The hospital must select its supported KMS product and approve its API, workload authentication, local trust anchor, custody and recovery policy. SEDM does not select a product or create a new trust root implicitly.

The adapter factory reads only `MEDICURIA_KMS_*` settings and credential references permitted by the existing chart. It must resolve keys from the selected local KMS through authenticated encrypted transport, enforce exact key identifiers and versions, and deny unknown, disabled, expired or unauthorized keys. For an HTTPS adapter, require a pinned deployment CA, hostname verification, explicit endpoint allow-list, bounded responses, strict response schema, short request deadline, redirect refusal and workload authentication such as mTLS. No raw key, credential, certificate private key or response body may enter logs, diagnostics or the infrastructure dashboard.

The current SPI requires the unwrapped AES-256 data key in process memory. A nonextractable HSM AES key cannot be supplied directly because `KmsKeyResolver` rejects a `SecretKey` whose `getEncoded()` returns null. A compatible design uses HSM-backed wrapping-key custody and an authorized local KMS data-key unwrap operation. Changing the clinical encryption contract to perform all cryptography inside an HSM requires a shared architecture decision and domain-owner implementation.

The resolver's indefinite cache is another integration decision. An adapter's successful startup lookup does not demonstrate fail-closed behavior after KMS revocation or outage. Security owners must specify whether already-unwrapped keys may remain usable during an outage, set approved cache and rotation lifetimes, and arrange revocation enforcement. Existing source must be updated and tested by its owner if the approved policy requires immediate denial. SEDM preserves this unresolved gate.

Rotation needs a new immutable versioned key identifier, an approved active-key switch and a retained decrypt allow-list. Before retiring a key, verify that protected records and retained backups remain recoverable under the approved retention policy. Key deletion and recovery need independent authorization, audit and an exercised custody procedure. Infrastructure-administrator status must confer no clinical-data privilege.

## Executable SPI probe

`ProviderConformanceProbe.java` uses the actual `ClinicalKmsProvider.Factory` service loader. Supply the reviewed adapter JAR and its dependencies on the classpath. Credentials are supplied by the approved environment or workload identity, following the adapter's existing factory contract. The probe never creates keys or sends patient data. It resolves the exact administrator-supplied active and retired key identifiers, suppresses provider process output and emits only a bounded JSON result.

Example commands on a qualified Linux administration host use the real application and adapter classpaths supplied by the release authority.

```sh
javac --release 25 -cp '/app/app.jar:/app/lib/*:/app/kms/*' \
  -d /private/sedm-probe ProviderConformanceProbe.java
java -cp '/private/sedm-probe:/app/app.jar:/app/lib/*:/app/kms/*' \
  org.medicuria.sedm.security.ProviderConformanceProbe approved-provider active-key-id retired-key-id
```

Exit 0 means the selected provider declared managed custody and returned keys compatible with the SPI. Exit 78 means the probe denied or could not verify the interface. The JSON always retains `productionAccepted:false`. Provider self-declaration does not prove independent custody, authorization, rotation, outage policy, hardware protection, recovery or hospital acceptance. The probe deadline is 15 seconds for the combined provider operation.

No production KMS provider or live issuer was supplied during this implementation. The tests use isolated, generated Java fixtures and exercise interface outcomes. They do not establish managed KMS operation, live P03 access, MFA or commissioning acceptance.

## Required acceptance evidence

`acceptance.json` records the security requirements and outstanding owner actions. Each live requirement needs the exact environment, source commit, command, sanitized result, artifact digest, responsible reviewer and approval reference. A successful probe does not change the existing clinical release restriction.

## Operation-bound approval

The SEDM engine's `VerifyApproval` contract requires the owner-restricted state directory to contain `approval-authority.json` with an independently provisioned actor identifier and one PKIX PEM Ed25519 public key. Each approval is a separate `<operation-id>.approval` file. Its signed payload binds the saved operation identifier, immutable plan digest, configuration fingerprint, approver and expiry. The expiry must be in the future and within one hour. The configured approver must differ from both the initiating and executing actors.

`SignApproval` requires an explicit external PKCS8 Ed25519 private key. It writes a new restricted approval file, refuses to overwrite an existing record and synchronizes the file before returning. The manager never creates approval keys or grants itself a trusted approver. Bootstrap possession and a host-change startup flag do not supply independent approval.

This local signing contract establishes verification against the administrator-provisioned approval key. The institution must separately establish the signer's real identity, authorization, MFA, clock trust, custody, revocation and approval policy. A caller-supplied display name does not establish that identity. Trust-file installation and rotation belong to the authenticated operating-system and hospital security boundary.

Executed engineering checks for this contribution are `go test ./internal/sedm -run '^TestApproval' -count=1 -v` from `tools/deployment-manager` using Go 1.27.4, with four test functions passing, and `python -m unittest discover -s tools/deployment-manager/tests -p test_security_requirements.py -v` from the repository root using Java 25.0.5, with five test functions passing. All signing keys and provider keys in those tests are generated synthetic fixtures.
