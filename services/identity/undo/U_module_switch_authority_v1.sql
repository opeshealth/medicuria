-- Takes module_switch_authority_v1.sql back. Only whoever may prepare staff accounts can then switch modules. The flag of a commissioned person is lost.
BEGIN;
DROP FUNCTION IF EXISTS medicuria_identity.module_switch_authority(uuid,uuid,uuid);
ALTER TABLE medicuria_identity.m33_authorities DROP COLUMN IF EXISTS can_switch_modules;
COMMIT;
