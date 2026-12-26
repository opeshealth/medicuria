-- MEDICURIA V1650 (M27, additive): the hospital director authorises the release of a body when the hospital has nobody else for it.
--  * A release waits for a person with the right to authorise it (m27:authorize). A hospital that gave this right to nobody could hand over no body.
--    Setting M27 release_by_director (ships 1): the director then authorises or refuses it. 0: only a person with the right does, as before.
--  * The decision is stamped on the release (authorised_as_director), and the database accepts the stamp only while the setting is on.
--  * What V940 asks is not touched: whoever asked for the release, and whoever checked its documents, never decides it. The director is no exception.
-- The earlier service keeps working: it never writes the stamp. Stored rows are not changed. Needs V1326 (hospital_setting).
-- Undo: undo/U1650__m27_director_authorises_a_release.sql
BEGIN;
ALTER TABLE medicuria_operations.mortuary_register_records ADD COLUMN authorised_as_director boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_operations.mortuary_register_director_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.authorised_as_director:=false; RETURN NEW; END IF;
 IF NEW.authorised_as_director IS DISTINCT FROM OLD.authorised_as_director AND NOT (NEW.authorised_as_director AND NEW.kind='RELEASE'
   AND OLD.status IN('PENDING','PROGRESS') AND NEW.status IN('OK','REJECTED')
   AND medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M27','release_by_director',1)=1) THEN
  RAISE EXCEPTION 'mortuary_director_release_not_allowed' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_director_rule() FROM PUBLIC;
CREATE TRIGGER mortuary_register_director_rule BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_director_rule();
COMMIT;
