-- MEDICURIA M30 governed retirement (additive; V001 is unchanged).
-- Adds the RETIRED activation end-state and records who retired an approved rule package and why.
-- Retirement never rewrites prior decisions: package content, hash and approvals stay immutable (V001 triggers).
-- Apply with the DATABASE MIGRATION role, never the runtime login.
BEGIN;

ALTER TABLE medicuria_content.activations DROP CONSTRAINT activations_status_check;
ALTER TABLE medicuria_content.activations ADD CONSTRAINT activations_status_check
 CHECK(status IN ('ACTIVE','SUPERSEDED','ROLLED_BACK','SUSPENDED','RETIRED'));

ALTER TABLE medicuria_content.rule_packages
 ADD COLUMN retired_by uuid,
 ADD COLUMN retired_at timestamptz,
 ADD COLUMN retire_reason varchar(500);
ALTER TABLE medicuria_content.rule_packages ADD CONSTRAINT retirement_recorded CHECK(
 (status = 'RETIRED') = (retired_by IS NOT NULL AND retired_at IS NOT NULL AND retire_reason IS NOT NULL AND length(btrim(retire_reason)) > 0));

COMMIT;
