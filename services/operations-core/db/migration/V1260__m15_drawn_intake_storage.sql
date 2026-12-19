-- MEDICURIA V1260: drawn blood bank registers (drawing 16) - the intended storage place written at intake.
-- The drawn "Receive a unit" and "Add a unit" forms carry a storage place. A unit stays in quarantine (storage_code NULL, V090 guard)
-- until a second person releases it to an approved place, so the place typed at intake is kept apart, as intake_storage_code. It is
-- written once at intake and never changed (identity of the intake, like origin_ref). The existing FORCE row-level security of
-- blood_units covers the new column; no new table.
BEGIN;
ALTER TABLE medicuria_operations.blood_units
 ADD COLUMN intake_storage_code varchar(160) CHECK(intake_storage_code IS NULL OR intake_storage_code ~ '^[A-Za-z0-9_.:/-]{1,160}$');

CREATE FUNCTION medicuria_operations.blood_unit_intake_storage_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.intake_storage_code IS DISTINCT FROM OLD.intake_storage_code THEN
  RAISE EXCEPTION 'blood_unit_identity_immutable' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_unit_intake_storage_guard BEFORE UPDATE ON medicuria_operations.blood_units
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_unit_intake_storage_guard();
REVOKE ALL ON FUNCTION medicuria_operations.blood_unit_intake_storage_guard() FROM PUBLIC;
COMMIT;
