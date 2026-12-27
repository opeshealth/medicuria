-- Takes V444 back. The witness jobs are again those the server was installed with.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings DROP COLUMN pharmacy_witness_jobs;
COMMIT;
