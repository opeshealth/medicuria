-- MEDICURIA V941: custody moves and releases of the drawn mortuary registers (V940) are linked to the intake they concern, so the register
-- shows the storage place (the destination of the latest confirmed move) and a release shows the fees owed (days held x the daily fee
-- stamped on it). The link is written once and never changed; it must point to an intake of the same facility. Additive only.
BEGIN;
ALTER TABLE medicuria_operations.mortuary_register_records ADD COLUMN intake_record_id uuid;
ALTER TABLE medicuria_operations.mortuary_register_records
 ADD CONSTRAINT mortuary_register_intake_fk FOREIGN KEY(cell_id,facility_id,intake_record_id)
  REFERENCES medicuria_operations.mortuary_register_records(cell_id,facility_id,record_id),
 ADD CONSTRAINT mortuary_register_intake_kind CHECK(intake_record_id IS NULL OR kind IN('MOVE','RELEASE'));
CREATE INDEX mortuary_register_by_intake ON medicuria_operations.mortuary_register_records(cell_id,facility_id,intake_record_id,kind)
 WHERE intake_record_id IS NOT NULL;

CREATE FUNCTION medicuria_operations.mortuary_register_intake_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE k text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.intake_record_id IS DISTINCT FROM OLD.intake_record_id THEN
  RAISE EXCEPTION 'mortuary_register_immutable' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' AND NEW.intake_record_id IS NOT NULL THEN
  SELECT kind INTO k FROM medicuria_operations.mortuary_register_records
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND record_id=NEW.intake_record_id;
  IF k IS DISTINCT FROM 'INTAKE' THEN RAISE EXCEPTION 'mortuary_intake_link_invalid' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER mortuary_register_intake_guard BEFORE INSERT OR UPDATE ON medicuria_operations.mortuary_register_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.mortuary_register_intake_guard();
REVOKE ALL ON FUNCTION medicuria_operations.mortuary_register_intake_guard() FROM PUBLIC;
COMMIT;
