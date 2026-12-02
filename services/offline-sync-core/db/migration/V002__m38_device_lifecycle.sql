-- MEDICURIA V002 (M38 only, additive): device lifecycle - remote-erase tracking and device replacement lineage.
-- bound_user stays immutable (V001 protect_device); reassignment is revoke + replacement device, never a rebind.
BEGIN;
ALTER TABLE medicuria_offline.devices
 ADD COLUMN erase_requested_at timestamptz,
 ADD COLUMN erase_confirmed_at timestamptz,
 ADD COLUMN erase_confirmed_by uuid,
 ADD COLUMN replaces_device_id uuid,
 ADD CONSTRAINT erase_confirm_pair CHECK((erase_confirmed_at IS NULL)=(erase_confirmed_by IS NULL)),
 ADD CONSTRAINT erase_confirm_needs_request CHECK(erase_confirmed_at IS NULL OR erase_requested_at IS NOT NULL),
 ADD CONSTRAINT erase_only_when_revoked CHECK(erase_requested_at IS NULL OR status='REVOKED'),
 ADD CONSTRAINT replacement_lineage FOREIGN KEY(cell_id,facility_id,replaces_device_id)
  REFERENCES medicuria_offline.devices(cell_id,facility_id,id);
-- erase evidence is write-once
CREATE FUNCTION medicuria_offline.protect_device_erase() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF (OLD.erase_requested_at IS NOT NULL AND NEW.erase_requested_at IS DISTINCT FROM OLD.erase_requested_at)
    OR (OLD.erase_confirmed_at IS NOT NULL AND (NEW.erase_confirmed_at IS DISTINCT FROM OLD.erase_confirmed_at OR NEW.erase_confirmed_by IS DISTINCT FROM OLD.erase_confirmed_by))
    OR NEW.replaces_device_id IS DISTINCT FROM OLD.replaces_device_id
 THEN RAISE EXCEPTION 'm38_immutable_record: device erase evidence' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER devices_protect_erase BEFORE UPDATE ON medicuria_offline.devices FOR EACH ROW EXECUTE FUNCTION medicuria_offline.protect_device_erase();
COMMIT;
