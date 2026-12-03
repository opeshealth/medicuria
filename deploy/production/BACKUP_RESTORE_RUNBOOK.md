# Backup and restore runbook

**Status: never executed against a production system.** The tooling cited below has run only on disposable PostgreSQL 18.6 with synthetic data. No RPO or RTO is claimed; the hospital sets them and proves them by drill. See also `docs/runbooks/M40_recovery_runbook.md`.

## Scope

| Data | Method |
| --- | --- |
| One PostgreSQL database per service (`medicuria_<name>`) and the identity database | WAL archiving plus base backup, shipped encrypted to object-locked off-site storage |
| KMS keys | Held by the KMS provider's own backup and replication. A database restore is useless without the keys, including retired ones |
| External-store secrets | The secret store's own backup |
| Chart values and image digests | Version-controlled deployer record, one per release |

Pods hold no durable state.

## Tooling (in `tools/`)

| Tool | Role |
| --- | --- |
| `m40_backup_chain.py` | Chained base backups |
| `m40_encrypt_backup_artifact.py`, `m40_verify_backup_artifact.py` | AEAD sealing and verification |
| `m40_kms_data_key.py` | Backup data keys via KMS. Needs its provider configured |
| `m40_object_lock_archive.py` | Object-lock shipping |
| `m40_catalogue_backup_inspector.py` | Catalogue-bound inspection |
| `m40_pitr_drill.py`, `m40_disposable_postgres18_pitr.sh` | Timed PITR drill |

Required inputs, none provided here: backup KMS provider, object store with retention lock, WAL archive location, retention policy, RPO and RTO.

## Isolated engineering drill

Run the encrypted drill on a disposable Linux runner with Docker, Python and the cryptography dependency pinned in the M40 recovery workflow. The drill creates its own PostgreSQL 18.6 containers and volumes. It uses a POSIX filesystem for authenticated key-file access and atomic file publication.

```bash
export MEDICURIA_M40_KMS_PROVIDER=local-test
export MEDICURIA_M40_OBJECT_STORE=local-test
export MEDICURIA_M40_LOCAL_TEST_ROOT="$(mktemp -d)"
python -m tools.m40_pitr_drill --allow-local-test-providers --evidence m40-drill.json
```

Preserve the JSON receipt and run ID. A completed drill reports `status=PASS`, `cleanup=verified`, the recovery target, content verification and the observed backup and restore durations. A running or failed receipt leaves recovery unverified. The encrypted local-test catalogue belongs in the disposable runner's private temporary storage.

The engine preflight expires after eight seconds. Docker operations share a twenty-minute deadline and cleanup has thirty seconds. If the engine becomes unavailable, restore access to that disposable engine and retry cleanup for the 32-character run ID printed at startup.

```bash
python -m tools.m40_pitr_drill --cleanup-run '<run-id>'
```

Cleanup uses the matching run label and name prefix, removes the identified test resources and checks for leftovers. The operator must inspect earlier, unlabelled drills separately. Record the hospital's approved recovery objectives and results from its own environment in the incident record.

## Backup

1. Enable WAL archiving on the database server with `archive_mode=on` to the off-site store.
2. Take a base backup on the agreed schedule, sealed with a KMS data key and shipped to object-locked storage.
3. Verify each artifact with `m40_verify_backup_artifact.py` and record the result.
4. Alert on archive lag or a failed verification.
5. Run a restore drill at the agreed interval, into an isolated environment.

## Restore

Perform with two people and an incident record. Restore never targets the live server without an explicit decision from the incident lead.

1. **Stop writes.** `helm upgrade` is not used here. Scale every Deployment in the release to 0 and confirm no pods remain.
2. **Pick a recovery point.** Note the target time and the backup chain that covers it.
3. **Verify** the artifacts with `m40_verify_backup_artifact.py`, then confirm the KMS can still unwrap the data key.
4. **Restore** the base backup to a new, empty PostgreSQL 18.6 server and replay WAL to the target. Promote it.
5. **Confirm roles.** Check each `medicuria_*_runtime` role is NOSUPERUSER, NOBYPASSRLS and owns nothing, and that RLS is forced. Rotate role passwords in the external store if credential exposure is in scope.
6. **Check the ledger.** `medicuria_migrator.applied` in each database must match the image's migrations. Do not hand-edit it. If the release is older than the backup's schema, redeploy the matching chart and image digests.
7. **Point the chart** at the restored server (`database.host`, `database.cidrs`) and run `helm upgrade`. The hooks apply only missing migrations.
8. **Start in stages.** Bring up privacy-core and audit-core first, then clinical-core, then the rest. Confirm clinical-core reaches `/health/ready`.
9. **Validate.** Check the audit chain, then confirm a known synthetic or designated test record reads correctly. Clinical sign-off comes from the hospital, not from this runbook.
10. **Record** the recovery point, data-loss window, timings and every deviation.

## Failure handling

| Symptom | Action |
| --- | --- |
| KMS cannot unwrap the data key | Stop. Escalate to key custodians; do not attempt key recreation |
| Artifact fails verification | Treat as compromised, and move to the previous chain |
| `migrate` reports a checksum mismatch | Stop. Compare image digest to release record; do not edit the ledger |
| clinical-core exits 78 | Read the stable refusal code; a trust input is wrong |
