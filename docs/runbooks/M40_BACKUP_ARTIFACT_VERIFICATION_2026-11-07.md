# M40 independently inspected backup artifacts

`tools/m40_verify_backup_artifact.py` checks a **local, staged backup artifact** against the SHA-256 and byte count in the authenticated M40 backup catalogue. It streams bytes, does not follow final-component symlinks, rejects non-files, checks file metadata before and after reading, and returns a machine-readable JSON verdict without a filename or sensitive content.

Example using synthetic data:

```sh
python tools/m40_verify_backup_artifact.py \
  --artifact /isolated/readonly/synthetic-backup.dump \
  --expected-sha256 '<catalogue SHA-256 hex>' \
  --expected-size '<catalogue byte count>'
```

Exit status 0 means the observed local file matches both recorded attributes; status 2 means rejected. This does **not** mean the backup is restorable, complete, encrypted correctly, or authorized for clinical recovery.

## Operational integration requirements

1. Run this verifier under a **separate restricted identity** with read-only access to an immutable snapshot or content-addressed staged object, not under the backup producer's credentials.
2. Resolve expected SHA-256 and byte count from the authenticated M40 catalogue by a scoped backup ID, never from the backup producer's payload alone. The utility does not authenticate or query the catalogue itself.
3. Record a durable, unique evidence reference to the verification execution (job identifier and immutable logs) and the returned observed digest, then submit the `INTEGRITY` result to the M40 API with the independent `m40:backup_verify` role. Do not allow the recording actor to submit its own verification.
4. Independently exercise actual restore, WAL archive continuity, key usability, object references, and storage retention through the remaining four M40 verification checks.
5. A local file can be replaced before/after this program runs; stage read-only snapshots with controlled provenance. Checks on a mutable file are not cryptographic evidence of the original remote object.
6. The utility does not attest a physical backup, object storage inventory, authorization, restore success, WAL replay, RPO, RTO, HSM integration, or hospital deployment.

## Evidence

Run `python -m unittest discover -s tests -p 'test_m40_backup_artifact.py' -v`.
Tests use synthetic file content and validate good digests, corrupt digests, wrong sizes, symlink and directory denial, invalid arguments and privacy-safe failure output.


## Actual PostgreSQL 18.6 physical WAL/PITR rehearsal — disposable synthetic data

The additional script \`tools/m40_disposable_postgres18_pitr.sh\` is not a simulated restore or backup digest inspection. It executes a complete, isolated **PostgreSQL 18.6** restore flow against three disposable Docker volumes:

1. Start a new PG18 primary with \`wal_level=replica\`, \`archive_mode=on\`, a separately mounted archive, and \`full_page_writes=on\`. There are **no host-published ports**.
2. Create synthetic marker records and take a physical \`pg_basebackup\` with streamed WAL.
3. Commit two separate transactions *after* backup. Switch and verify real archive segments; place a trusted UTC recovery target **between** the transactions.
4. Stop the primary. Populate an entirely new PostgreSQL 18 data directory from the base backup, mount the archived WAL read-only, create \`recovery.signal\`, and configure \`restore_command\`, \`recovery_target_time\`, and \`recovery_target_action=pause\`.
5. Start a separate recovered PostgreSQL 18 server and run authoritative SQL queries to prove that the initial row and first post-backup transaction exist, while the later committed transaction does **not**. Require \`pg_is_in_recovery() = true\`; a full SQL proof is required for success. All disposable data, containers and volumes are removed when the test exits.

\`bash tools/m40_disposable_postgres18_pitr.sh\` is the direct runner command; GitHub Actions \`.github/workflows/m40-disposable-pitr-ci.yml\` executes it for each relevant PR and push to main.

**Acceptance limits:** CI uses an empty synthetic database, a disposable administrator and ephemeral local Docker volumes. It does **not** test hospital-scale RPO/RTO, immutable remote offsite storage, production multi-region replicas, real backup catalogue identity, provider secrets, HSM/KMS recovery keys, clinical payloads, data residency, signed operator approvals, network failure, or actual hospital cutover. The M40 backup/restore module must remain *production-integration unverified* until all relevant provider deployment and independent recovery gates are satisfied.


## Authenticated encryption of a staged backup — AES-256-GCM

\`tools/m40_encrypt_backup_artifact.py\` is a **distinct authenticated encryption/restore component**, building on the existing independently verified M40 catalogue and SHA-256 artifact checker rather than recreating either.

The encryption tool streams a regular absolute-path backup file through **AES-256-GCM**, using a cryptographically random 96-bit nonce and a **unique 256-bit data key provisioned by an independent KMS/workload agent** as a protected 32-byte raw-key file. The bounded, deterministic header contains a version, algorithm, random nonce, opaque hospital-cell/facility/backup UUIDs, key reference, original SHA-256 and original byte count. The entire header is AES-GCM additional authenticated data. The ciphertext is released to a restrictive \`0600\` output only via an atomic hard-link promotion after encryption and source-change checks; an existing output is never overwritten. A failed process cleans its temporary staging path.

The decryptor **must receive the exact cell, facility, backup ID, key reference, original SHA-256 and byte count from the independently authenticated M40 catalogue** — never from the backup object's self-declared header. It rejects mismatched metadata, corrupted ciphertext/tag, bad size/digest, wrong key, symlink final components, modified protocol versions and noncanonical headers. It writes plaintext to an exclusive \`0600\` temporary file and promotes it to the trusted destination **only after GCM tag authentication, source size and independent SHA-256 verification**. A rejected backup must not leave any promoted plaintext.

For backups larger than **16 GiB**, create separately scoped parts with independent keys/nonces and catalogue entries; this tool intentionally refuses oversized single-envelope objects rather than relying on one long-lived GCM nonce.

Illustrative local invocation with independently provisioned values and a synthetic backup:

\`\`\`sh
python tools/m40_encrypt_backup_artifact.py encrypt \
  --source /restricted/staging/backup.dump \
  --output /restricted/ciphertext/backup.m40-aead \
  --key-file /restricted/kms/m40-one-use-data-key \
  --cell-id '<catalogue cell UUID>' \
  --facility-id '<catalogue facility UUID>' \
  --backup-id '<catalogue backup UUID>' \
  --key-ref 'kms:opaque-key-id'

python tools/m40_encrypt_backup_artifact.py decrypt \
  --source /restricted/ciphertext/backup.m40-aead \
  --output /restricted/quarantine/restore.dump \
  --key-file /restricted/kms/m40-one-use-data-key \
  --cell-id '<independently authenticated catalogue cell UUID>' \
  --facility-id '<catalogue facility UUID>' \
  --backup-id '<catalogue backup UUID>' \
  --key-ref 'kms:opaque-key-id' \
  --expected-sha256 '<catalogue plaintext SHA-256>' \
  --expected-size 123456
\`\`\`

The tool's JSON output is path/secret-free. It is a local cryptographic executor, **not** an external S3/Azure/GCS sender, catalogue API, KMS client, immutable object-lock configuration, archival scheduler or authorization grant. The raw 32-byte key must not be stored in this repository, a container image, environment variable or the same object storage as the encrypted backup; the KMS agent should issue a new envelope key for each backup or independently keyed part. The metadata header remains **visible** in ciphertext; UUIDs must be opaque, not patient identifiers.

**Gating and limitations:** CI installs the pinned Python Cryptographic Authority \`cryptography==50.0.2\`, runs true encryption/decryption using synthetic fixtures, checks deliberate tampering/wrong keys, then reuses the existing \`m40_verify_backup_artifact.py\` for independent post-decrypt digest checking. No production KMS/HSM, offsite replication, immutable retention, legally authorized restore, hospital RPO/RTO or real patient backups are present. Do not upgrade a backup to VERIFIED merely because this utility emitted \`encrypted:true\`; maintain all **five existing M40 independent backup checks**.


## S3 Object Lock offsite archiver and independent ciphertext proof

\`tools/m40_object_lock_archive.py\` is the **S3 COMPLIANCE-mode archive/readback seam** following the existing M40 authenticated AES-256-GCM \`tools/m40_encrypt_backup_artifact.py\`. It is not an alternative encryption tool or a parallel backup catalogue.

### Production preconditions and roles

- An **independently managed AWS S3 or standards-compatible S3 Object Lock bucket** must have *Object Lock enabled from bucket creation* and **versioning Enabled**. The tool checks both settings remotely and rejects missing/disabled lock. The application does not create buckets or change their policy.
- The **producer IAM role** must be limited to an approved cell/facility/object prefix and the minimum create-only \`s3:PutObject\`/\`s3:PutObjectRetention\` (and required object-lock configuration read) actions. It must not have \`s3:DeleteObject\`, \`s3:BypassGovernanceRetention\`, \`s3:PutBucketPolicy\`, bucket administration or the independent verifier role.
- The **independent verifier IAM role** must have only \`s3:GetObjectVersion\`, \`s3:GetObjectRetention\`, \`s3:GetObjectVersionAttributes\` or the provider's exact equivalent, plus minimum bucket lock/version configuration reads; it must not write/delete any object version. The host obtains credentials from an independent workload identity/instance profile/short-lived provider session. Never pass a static cloud access key on the CLI or commit one to Git.
- The expected object SHA-256, ciphertext byte count, UUIDs, minimum retention and the required immutable version ID are sourced from the independently authenticated M40 catalogue, not from the object itself. The archive step must receive policy-approved \`--retention-days\` (30–3650); an operator may have stricter statutory retention. Independent verifier records the returned proof under its own job identity and routes evidence to the existing M40 maker/checker workflow.
- The archive tool currently supports a maximum **5 GiB encrypted object** via a single S3 \`PutObject\`; larger actual hospital backups require a **separately engineered and tested** multipart, manifest-bound, retention-safe sequence. The AES-GCM envelope's own 16 GiB cap is not a guarantee of S3 PutObject support.

### Upload and independent verify

\`\`\`sh
# A separate workload has already encrypted and independently catalogued this file.
python tools/m40_object_lock_archive.py upload \
 --bucket medicuria-cell-backup-worm \
 --source /restricted/staging/backup.m40-aead \
 --cell-id '<catalogue hospital cell UUID>' \
 --facility-id '<catalogue facility UUID>' \
 --backup-id '<catalogue backup UUID>' \
 --ciphertext-sha256 '<authenticated catalogue encrypted SHA256>' \
 --ciphertext-size 1000000 \
 --retention-days 365

# A different verifier principal must independently authenticate this catalogue.
python tools/m40_object_lock_archive.py verify \
 --bucket medicuria-cell-backup-worm \
 --cell-id '<same cell UUID from authenticated catalogue>' \
 --facility-id '<same facility UUID>' \
 --backup-id '<same backup UUID>' \
 --ciphertext-sha256 '<same ciphertext SHA256>' \
 --ciphertext-size 1000000 \
 --version-id '<archived version ID independently recorded>' \
 --min-retain-until '2027-11-07T21:00:00+00:00'
\`\`\`

No client-supplied bucket-side storage URL or network redirects are used by default. The SDK uses SigV4 and the runtime's independent credential chain. For a non-AWS provider the custom endpoint must be \`https://\` and match an explicitly configured expected hostname. The tool rejects untrusted, credential-bearing, insecure or arbitrary-path endpoints.

The object key is deterministic from opaque identifiers and the ciphertext digest, with a **conditional \`If-None-Match: *\` upload** to avoid replacing the current object. The returned immutable version ID is mandatory. Each version is uploaded with COMPLIANCE Object Lock retention and metadata recording the exact encrypted digest/size/hospital/facility/backup identity. The uploader returns an upload version ID and a **requested** retention date with \`ARCHIVED_UNVERIFIED\`, without granting the producer remote object-read privileges. Only the independent verifier checks the remotely enforced COMPLIANCE retention metadata and ciphertext bytes before returning \`verified:true\`.

The independent \`verify\` execution reads **exactly the recorded version** under a separate authority. It rechecks bucket versioning and Object Lock, object metadata, actual COMPLIANCE retention date, content length, and streams every ciphertext byte into its own SHA-256 digest. It returns a proof of remote encrypted-object integrity only when all checks pass. This still does not prove KMS recovery or an actual PostgreSQL restore. The verifier cannot produce the GCM plaintext; decryption must be a separately authorized restore under the previously implemented authenticated AES-GCM tool.

### Remaining external operational acceptance gates

Actual **AWS/MinIO/cloud tenant deployment**, independent producer and verifier IAM grants, VPC/private endpoint policy, provider lock enforcement against privileged administrators, immutable remote bucket/replication, AWS KMS/HSM data-key unseal and rotation, offsite region/data residency, catalogue signing and WAL continuity, operational alerting, timed recoveries and hospital RPO/RTO have **not** been established by the included CI. The CI exercises actual boto3 S3 API calls against the in-process Moto S3 emulator and real AES-GCM encrypted synthetic backups, not a live provider. An emulator success is production-oriented source evidence only, not institutional certification or proof of remote immutability.


## AWS KMS per-backup data-key issuance and independent restore (2026-11-07)

\`tools/m40_kms_data_key.py\` implements the actual AWS KMS **GenerateDataKey** and **Decrypt** API boundaries through the preconfigured botocore/boto3 workload identity. It complements the existing AES-256-GCM streaming backup tool and S3 COMPLIANCE Object Lock archive; it does **not** create a second encryption system or overwrite the M40 catalogue.

For every approved backup UUID it requests **a new AES_256, 32-byte data-encryption key**, bound by the KMS \`EncryptionContext\` to exact opaque hospital cell UUID, facility UUID, backup UUID and the fixed purpose \`M40_BACKUP_DEK_V1\`. The output is a restricted \`0600\` raw key staging file for the existing AES-GCM encryption worker **plus** an independently stored, ciphertext-only KMS receipt. The receipt contains a version, exact KMS key ARN, context and sealed data key. The module never puts raw key bytes, patient data, file paths or credentials in stdout, Git history or the JSON receipt.

For disaster recovery, a **separately authorized restore identity** supplies a *trusted* catalogue receipt plus the independently approved KMS key ARN and exact cell/facility/backup UUIDs. The restore worker rejects mismatched/noncanonical/tampered receipt metadata before making the KMS request, then requests \`Decrypt\` with the full original authenticated encryption context. If KMS refuses, the returned key ID is unexpected, the output already exists or the result is not exactly 32 bytes, restore fails closed with no promoted key. On success, the existing M40 AES-GCM restore code still independently authenticates the GCM tag and validates the original catalogue digest/size before releasing plaintext.

Example (synthetic paths only, IAM credentials supplied by separately provisioned workload roles):

\`\`\`sh
# Backup producer: separate GenerateDataKey-only, tightly scoped workload role
python tools/m40_kms_data_key.py generate \
 --key-arn 'arn:aws:kms:eu-west-1:123456789012:key/00000000-0000-0000-0000-000000000001' \
 --cell-id '<catalogue cell UUID>' --facility-id '<catalogue facility UUID>' \
 --backup-id '<catalogue backup UUID>' \
 --receipt-file /restricted/catalogue-staging/sealed-data-key.json \
 --key-file /restricted/shortlived/plain-dek.bin

# Then encrypt via tools/m40_encrypt_backup_artifact.py using the generated DEK.
# Record the sealed receipt in a separately authenticated catalogue, remove
# transient local plaintext keys, and send encrypted ciphertext via S3 Object Lock.

# Independently authorized restore identity (Decrypt-only) with clinical approval:
python tools/m40_kms_data_key.py recover \
 --key-arn 'arn:aws:kms:eu-west-1:123456789012:key/00000000-0000-0000-0000-000000000001' \
 --cell-id '<approved catalogue cell UUID>' --facility-id '<catalogue facility UUID>' \
 --backup-id '<catalogue backup UUID>' \
 --receipt-file /restricted/catalogue-verified/sealed-data-key.json \
 --key-file /restricted/shortlived/recovered-dek.bin
\`\`\`

**Operational security requirements:** the producer IAM workload role must have only the intended KMS GenerateDataKey permission for the exact key and allowed encryption context, not Decrypt or key administration. Restore identity must independently receive only approved Decrypt permission with explicit approval and evidence, never GenerateDataKey or broad IAM/KMS administration. Encrypt/restore workers must restrict temporary key mount paths and unlink raw keys promptly; file unlink is not guaranteed forensic secure erasure of underlying storage. Full KMS key creation, scheduled rotation, provider HSM policy, key-disable recovery, offsite region, KMS audit evidence, short-lived workload identity, encrypted catalogue authenticity and emergency/dual control are **not configured by this source**. IAM grants and actual KMS calls must be verified in a deployed environment.

**CI evidence boundary:** GitHub CI exercises real boto3/KMS API requests using the Moto KMS emulator with synthetic encrypted artifacts and the genuine \`cryptography\` AES-GCM primitive. It does **not** use a live AWS account, provider HSM, hospital personal data, production IAM separation or a genuine third-party restore. Successful emulator tests do not justify claiming hospital RPO/RTO or production certification.
