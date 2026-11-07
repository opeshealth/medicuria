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
