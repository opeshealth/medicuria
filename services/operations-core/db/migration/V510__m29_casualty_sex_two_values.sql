-- MEDICURIA V510 (M29): a casualty's sex is male or female, or not yet recorded. Owner decision 2026-12-13: the platform has two sexes, male
-- and female; "unknown" is not a sex. V505 is not edited (it may already be applied).
-- m29_casualties is the current state of each casualty. Quick entry during a mass-casualty incident may leave the sex empty (NULL) until it is
-- known; nothing else is accepted. A casualty stored as 'UNKNOWN' is set to NULL: the same fact (not recorded), written the new way.
-- The guard trigger (V505) only lets an UPDATE through as the next version, so each corrected casualty gets version+1 and a CORRECTION event
-- in m29_casualty_events, written by the fixed identifier below, which stands for "the V510 migration" and is no member of staff:
--   md5('medicuria.system.migration.v510-casualty-sex')::uuid
-- Earlier events keep the snapshot they recorded (the events table is append-only and is not rewritten).
-- Rollback: none needed for the data (NULL and 'UNKNOWN' both mean not recorded); restoring the V505 CHECK would re-admit 'UNKNOWN'.
BEGIN;

-- The migration owner may be a non-superuser, so FORCE RLS would hide every row from the correction below.
-- It is lifted for the owner only inside this transaction (ACCESS EXCLUSIVE) and restored before COMMIT (precedent: V144).
ALTER TABLE medicuria_operations.m29_casualties NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m29_casualty_events NO FORCE ROW LEVEL SECURITY;

-- Drop the V505 column CHECKs by what they constrain, not by a guessed name.
DO $drop$
DECLARE c record;
BEGIN
 FOR c IN SELECT con.conname, rel.relname FROM pg_constraint con
   JOIN pg_class rel ON rel.oid = con.conrelid JOIN pg_namespace n ON n.oid = rel.relnamespace
   WHERE n.nspname = 'medicuria_operations' AND con.contype = 'c'
     AND ((rel.relname = 'm29_casualties' AND pg_get_constraintdef(con.oid) LIKE '%sex%')
       OR (rel.relname = 'm29_casualty_events' AND pg_get_constraintdef(con.oid) LIKE '%action%'))
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I DROP CONSTRAINT %I', c.relname, c.conname);
 END LOOP;
END $drop$;

ALTER TABLE medicuria_operations.m29_casualties ALTER COLUMN sex DROP NOT NULL;
-- The event vocabulary gains CORRECTION, written only by data corrections such as this one (never by the board's commands).
ALTER TABLE medicuria_operations.m29_casualty_events ADD CONSTRAINT m29_casualty_events_action_check
 CHECK (action IN ('REGISTER','TRIAGE','IDENTIFY','DISPOSITION','DESCRIBE','CORRECTION'));

WITH fixed AS (
 UPDATE medicuria_operations.m29_casualties
    SET sex = NULL, version = version + 1, updated_by = md5('medicuria.system.migration.v510-casualty-sex')::uuid, updated_at = clock_timestamp()
  WHERE sex = 'UNKNOWN'
 RETURNING cell_id, facility_id, casualty_id, version
)
INSERT INTO medicuria_operations.m29_casualty_events (cell_id, facility_id, event_id, casualty_id, version, action, snapshot, actor_id, command_id)
SELECT f.cell_id, f.facility_id, gen_random_uuid(), f.casualty_id, f.version, 'CORRECTION',
       jsonb_build_object('sex', NULL, 'reason', 'sex not recorded is stored empty (V510)'),
       md5('medicuria.system.migration.v510-casualty-sex')::uuid,
       md5('medicuria.system.migration.v510-casualty-sex|' || f.casualty_id::text)::uuid
FROM fixed f;

-- Validated: after the correction no row holds anything but MALE, FEMALE or NULL.
ALTER TABLE medicuria_operations.m29_casualties ADD CONSTRAINT m29_casualties_sex_check CHECK (sex IN ('MALE','FEMALE'));

ALTER TABLE medicuria_operations.m29_casualties FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m29_casualty_events FORCE ROW LEVEL SECURITY;
COMMIT;
