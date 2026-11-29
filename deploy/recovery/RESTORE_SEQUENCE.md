# SEDM recovery integration

Use `deploy/production/BACKUP_RESTORE_RUNBOOK.md` and the existing M40 backup/PITR tools as the recovery authority. SEDM may assemble a plan and capture evidence, but replacing an operational database requires explicit incident authorization and independent approval.

1. Select an independently stored encrypted base backup and covering WAL chain. Verify artifact integrity, signer, catalogue identity, schema version, object inventory and audit checkpoint.
2. Confirm managed KMS access to active and retired key versions, and the separately approved secret-store recovery procedure. No application key is generated as a substitute for missing recovery material.
3. Restore PostgreSQL 18.6 into an isolated, empty target with clinical egress disabled. Restore objects, authorized configurations and audit evidence separately. Capture actual timings.
4. Verify restricted runtime roles, database ownership and FORCE RLS with the approved non-owner runtime identities. Compare the migration checksum ledger against the exact release image.
5. Reconcile external payments, dispensing and other effects completed after the chosen recovery point. Keep corresponding egress disabled until each ambiguity is resolved by its owner.
6. Reconcile audit chains, orphan objects, database/object references, inbox/outbox generations and encryption key availability.
7. Run approved synthetic workflows and independent security/operational acceptance. Record the recoverable point and observed RPO/RTO.
8. Require incident lead approval before changing the live endpoint or reopening writes. Preserve the previous target for forensic review according to the custody policy.

A checksum check verifies bytes. A completed backup job verifies an observed job outcome. Only a successful isolated restoration and reconciliation establishes recoverability for its tested scope. Identity, key custody, attachments, imaging and retention custody need their own independently recorded recovery evidence.
