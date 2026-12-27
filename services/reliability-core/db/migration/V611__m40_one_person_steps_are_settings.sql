-- MEDICURIA V611 (M40, additive): whether another person checks a solved incident, and approves the backup objectives, is the hospital's choice.
--  * incident_check_needs_second_person: an incident is confirmed solved by another person than its owner and the one who reported it (V001).
--  * backup_policy_needs_second_person: the backup and recovery objectives are approved by another person than the one who wrote them (V002).
--  * Both ship 1, as before. 0: the same person may, when they hold the right.
--  * The rule in force is stamped on the row at that step, always from the setting and never from what the writer sent; the check reads the stamp.
--  * The check of a backup, its restore and the steps of a recovery keep their two people: they protect every record of the hospital.
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. Undo: db/undo/U611.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_reliability.incidents ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_reliability.backup_policies ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_reliability.incidents.single_person_allowed IS 'M40 incident_check_needs_second_person was 0 when this incident was confirmed solved';
COMMENT ON COLUMN medicuria_reliability.backup_policies.single_person_allowed IS 'M40 backup_policy_needs_second_person was 0 when these objectives were approved';

CREATE FUNCTION medicuria_reliability.person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE needed numeric; decided boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF TG_TABLE_NAME='incidents' THEN decided:=OLD.status<>'RESOLVED' AND NEW.status='RESOLVED';
 ELSE decided:=OLD.status='DRAFT' AND NEW.status='ACTIVE'; END IF;
 IF decided THEN
  SELECT CASE WHEN jsonb_typeof(s.value)='number' THEN (s.value #>> '{}')::numeric END INTO needed FROM medicuria_reliability.facility_settings s
   WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.setting_key=TG_ARGV[0];
  NEW.single_person_allowed:=COALESCE(needed,1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_reliability.person_rule() FROM PUBLIC;
-- Their names run before the guards of the tables (triggers of one kind run in the order of their names).
CREATE TRIGGER a_incidents_person_rule BEFORE INSERT OR UPDATE ON medicuria_reliability.incidents
 FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.person_rule('incident_check_needs_second_person');
CREATE TRIGGER a_backup_policies_person_rule BEFORE INSERT OR UPDATE ON medicuria_reliability.backup_policies
 FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.person_rule('backup_policy_needs_second_person');

ALTER TABLE medicuria_reliability.incidents DROP CONSTRAINT verifier_independent,
 ADD CONSTRAINT verifier_independent CHECK(verified_by IS NULL OR owner_id IS NULL OR verified_by<>owner_id OR single_person_allowed);
ALTER TABLE medicuria_reliability.backup_policies DROP CONSTRAINT policy_approver_independent,
 ADD CONSTRAINT policy_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);

-- The guard of V002, which now lets the stamp of the trigger above through.
CREATE OR REPLACE FUNCTION medicuria_reliability.protect_backup_policy() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR NEW.version<>OLD.version+1
    OR to_jsonb(NEW)-'status'-'approved_by'-'retired_by'-'version'-'updated_at'-'single_person_allowed' IS DISTINCT FROM to_jsonb(OLD)-'status'-'approved_by'-'retired_by'-'version'-'updated_at'-'single_person_allowed'
    OR NOT ((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
    OR (OLD.approved_by IS NOT NULL AND NEW.approved_by IS DISTINCT FROM OLD.approved_by)
 THEN RAISE EXCEPTION 'm40_invalid_transition: backup policy' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
