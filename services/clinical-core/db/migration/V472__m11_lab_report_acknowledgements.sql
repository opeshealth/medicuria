-- M11 closed-loop result acknowledgement (audit W5-02). A clinician records that they have read a released laboratory report version.
-- One acknowledgement per report version: an amended report is a new version and needs its own acknowledgement. Append-only; the command row in
-- lab_command_audit (hash-chained) is the audit record. Nothing here interprets the result or closes a critical-result notification (that stays H05).
BEGIN;
CREATE TABLE lab_report_acknowledgements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 report_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 acknowledged_by uuid NOT NULL,
 acknowledged_at timestamptz NOT NULL,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 PRIMARY KEY (tenant_id, facility_id, report_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, report_id) REFERENCES lab_reports(tenant_id, facility_id, report_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE FUNCTION lab_report_acknowledgements_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE rep_patient uuid;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'report acknowledgements are append-only' USING ERRCODE = '23514'; END IF;
 SELECT patient_id INTO rep_patient FROM lab_reports WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND report_id = NEW.report_id;
 IF rep_patient IS DISTINCT FROM NEW.patient_id THEN RAISE EXCEPTION 'acknowledgement patient differs from the report patient' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_report_acknowledgements_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_report_acknowledgements FOR EACH ROW EXECUTE FUNCTION lab_report_acknowledgements_guard();
ALTER TABLE lab_report_acknowledgements ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_report_acknowledgements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_report_acknowledgements FROM PUBLIC;
CREATE TRIGGER m39_cell_write_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON lab_report_acknowledgements
 FOR EACH STATEMENT EXECUTE FUNCTION public.m39_require_cell_write_placement();
COMMIT;
