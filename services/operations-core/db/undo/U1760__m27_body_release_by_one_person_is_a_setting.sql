-- MEDICURIA U1760 (operations-core) - takes V1760 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person asked for (or checked) and decided a release: the earlier check refuses such a row.
-- Afterwards another person is always needed again, as V940 asks. Lost: the setting's effect; stamps, events and setting history stay.
-- The migrator's list (medicuria_migrator.applied) still names V1760 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.mortuary_register_records IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.mortuary_register_records WHERE kind='RELEASE' AND ((status IN('OK','REJECTED') AND decided_by=created_by)
   OR (status='OK' AND decided_by=checked_by))) THEN RAISE EXCEPTION 'one person decided an own release: keep V1760'; END IF;
END $u$;
CREATE OR REPLACE FUNCTION medicuria_operations.mortuary_register_move_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF NEW.kind='MOVE' AND OLD.status='PENDING' AND NEW.status='DONE' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M27','custody_move_second_person',0)=0;
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.mortuary_register_records
 DROP CONSTRAINT mortuary_register_release_second_person,
 DROP CONSTRAINT mortuary_register_refusal_second_person,
 ADD CHECK(kind<>'RELEASE' OR status<>'OK' OR (decided_by IS NOT NULL AND decided_by<>created_by AND decided_by<>checked_by)),
 ADD CHECK(kind<>'RELEASE' OR status<>'REJECTED' OR (decided_by IS NOT NULL AND decided_by<>created_by AND length(btrim(COALESCE(decision_reason,'')))>=3));
COMMIT;
