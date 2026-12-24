-- V1391: a person may hold up to 512 rights, as in the identity database (services/identity/db/rights_ceiling_v1.sql).
-- V002 stops the copied grant at 128, which two jobs of one person can pass. No right is given or taken here.
DO $c$
DECLARE c record;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_operations.workforce_grants'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) LIKE '%array_length(permissions, 1)%' LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.workforce_grants DROP CONSTRAINT %I',c.conname);
 END LOOP;
END $c$;
ALTER TABLE medicuria_operations.workforce_grants ADD CONSTRAINT workforce_grants_permissions_check CHECK(array_length(permissions,1) BETWEEN 1 AND 512);
-- Undo: the same statements with 128. Refused while a grant holds more; an older release runs with the wide check, so the undo is not needed for it.
