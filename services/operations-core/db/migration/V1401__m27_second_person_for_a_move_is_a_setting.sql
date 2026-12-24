-- MEDICURIA V1401 (M27, additive): who confirms a body move is a hospital setting.
--  * Until now a custody move (V940) was always confirmed by someone other than who recorded it, so a mortuary with one attendant on duty could
--    never finish a move. Setting M27 custody_move_second_person (ships 0): the attendant who recorded the move may confirm it. 1: another person does.
--  * The rule in force is stamped on the move when it is confirmed, always from the setting and never from what the writer sent; the CHECK reads the
--    stamp. At every other step the stamp does not change.
--  * The release of a body is not touched: it is authorised or refused by another person, always.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326 (hospital_setting).
BEGIN;
ALTER TABLE medicuria_operations.mortuary_register_records ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
-- V940 gave this check no name: it is the only one about a MOVE that reads decided_by.
DO $do$
DECLARE names text[];
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_operations.mortuary_register_records'::regclass AND contype='c'
  AND pg_get_constraintdef(oid) LIKE '%''MOVE''%' AND pg_get_constraintdef(oid) LIKE '%decided_by%';
 IF COALESCE(cardinality(names),0)<>1 THEN RAISE EXCEPTION 'mortuary_move_check_not_found'; END IF;
 EXECUTE format('ALTER TABLE medicuria_operations.mortuary_register_records DROP CONSTRAINT %I',names[1]);
END $do$;
ALTER TABLE medicuria_operations.mortuary_register_records ADD CONSTRAINT mortuary_register_move_second_person
 CHECK(kind<>'MOVE' OR status<>'DONE' OR (decided_by IS NOT NULL AND (decided_by<>created_by OR single_person_allowed)));

CREATE FUNCTION medicuria_operations.mortuary_register_move_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF NEW.kind='MOVE' AND OLD.status='PENDING' AND NEW.status='DONE' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M27','custody_move_second_person',0)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_move_rule() FROM PUBLIC;
CREATE TRIGGER mortuary_register_move_rule BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_move_rule();
COMMIT;
