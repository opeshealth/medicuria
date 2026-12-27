-- MEDICURIA V1760 (M27, additive): who authorises the release of a body is a hospital setting.
--  * Until now (V940) a release was authorised by someone else than who asked for it and who checked its documents, and refused by someone else than who asked.
--    Setting M27 body_release_needs_second_person ships 1, as before. 0: the same person may, when they hold the right to authorise.
--  * The rule in force is stamped on the release when it is decided, always from the setting and never from what the writer sent; the checks read the stamp.
--  * Switching it off takes a reason and a second person (V1666 reads the name of the setting). Identity, checked documents and one handover stay asked in every case.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326, V1401.
-- Undo: undo/U1760__m27_body_release_by_one_person_is_a_setting.sql
BEGIN;
SET LOCAL lock_timeout='10s';
-- V940 gave these two checks no name: they are the only ones about a RELEASE that read decided_by.
DO $do$
DECLARE names text[]; n text;
BEGIN
 SELECT array_agg(conname::text) INTO names FROM pg_constraint WHERE conrelid='medicuria_operations.mortuary_register_records'::regclass AND contype='c'
  AND pg_get_constraintdef(oid) LIKE '%''RELEASE''%' AND pg_get_constraintdef(oid) LIKE '%decided_by%';
 IF COALESCE(cardinality(names),0)<>2 THEN RAISE EXCEPTION 'mortuary_release_checks_not_found'; END IF;
 FOREACH n IN ARRAY names LOOP EXECUTE format('ALTER TABLE medicuria_operations.mortuary_register_records DROP CONSTRAINT %I',n); END LOOP;
END $do$;
ALTER TABLE medicuria_operations.mortuary_register_records
 ADD CONSTRAINT mortuary_register_release_second_person
  CHECK(kind<>'RELEASE' OR status<>'OK' OR (decided_by IS NOT NULL AND ((decided_by<>created_by AND decided_by<>checked_by) OR single_person_allowed))),
 ADD CONSTRAINT mortuary_register_refusal_second_person
  CHECK(kind<>'RELEASE' OR status<>'REJECTED' OR (decided_by IS NOT NULL AND (decided_by<>created_by OR single_person_allowed) AND length(btrim(COALESCE(decision_reason,'')))>=3));

-- The rule of V1401 for a move, unchanged, and the same for a release.
CREATE OR REPLACE FUNCTION medicuria_operations.mortuary_register_move_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF NEW.kind='MOVE' AND OLD.status='PENDING' AND NEW.status='DONE' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M27','custody_move_second_person',0)=0;
 ELSIF NEW.kind='RELEASE' AND OLD.status IN('PENDING','PROGRESS') AND NEW.status IN('OK','REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M27','body_release_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
