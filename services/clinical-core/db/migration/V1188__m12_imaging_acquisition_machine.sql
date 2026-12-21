-- MEDICURIA V1188 - M12 machine used for a scan (drawing 8-imaging.html, Record scan: "Machine used", 8-1740; item 119). Additive only.
-- The acquisition names the machine from the department's machine register (V509). The dose log shows it.
-- Patient safety: the database refuses a machine that is OUT_OF_SERVICE; a RESTRICTED machine stays usable, as the register describes it.
-- The column is optional so scans recorded before this change, and scanners that record without the form, keep working.
ALTER TABLE imaging_acquisitions ADD COLUMN machine_id uuid;
ALTER TABLE imaging_acquisitions ADD CONSTRAINT imaging_acquisitions_machine_fk
 FOREIGN KEY (tenant_id, facility_id, machine_id) REFERENCES imaging_machines(tenant_id, facility_id, machine_id);
CREATE INDEX imaging_acquisitions_machine_idx ON imaging_acquisitions(tenant_id, facility_id, machine_id) WHERE machine_id IS NOT NULL;

CREATE FUNCTION imaging_acquisitions_machine_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NEW.machine_id IS NOT NULL AND EXISTS (SELECT 1 FROM imaging_machines m WHERE m.tenant_id = NEW.tenant_id AND m.facility_id = NEW.facility_id
     AND m.machine_id = NEW.machine_id AND m.state_code = 'OUT_OF_SERVICE') THEN
  RAISE EXCEPTION 'the machine is out of service' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER imaging_acquisitions_machine_guard BEFORE INSERT ON imaging_acquisitions FOR EACH ROW EXECUTE FUNCTION imaging_acquisitions_machine_guard();
