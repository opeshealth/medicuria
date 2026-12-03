-- MEDICURIA V062 - M08 medication reconciliation (reported, prescribed and external medications). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Prepared by one person and confirmed by another, enforced here as well as in the service. No discrepancy rules are authored: a discrepancy is what the preparer records.
-- A medication may be an M30 reference or, for a patient-reported item, free text. Additive; authority-free (see R062).
CREATE TABLE medication_reconciliations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reconciliation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 status text NOT NULL CHECK (status IN ('SUBMITTED','CONFIRMED','REJECTED')),
 prepared_by uuid NOT NULL,
 prepared_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 decision_reason_code text CHECK (decision_reason_code IS NULL OR decision_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, reconciliation_id),
 UNIQUE (tenant_id, facility_id, reconciliation_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK ((status = 'SUBMITTED') = (decided_by IS NULL)),
 CHECK ((status = 'SUBMITTED') = (decided_at IS NULL)),
 CHECK (decided_by IS NULL OR decided_by <> prepared_by)
);
CREATE UNIQUE INDEX medication_reconciliations_one_open ON medication_reconciliations (tenant_id, patient_id) WHERE status = 'SUBMITTED';
CREATE TABLE medication_reconciliation_lines (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reconciliation_id uuid NOT NULL,
 line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 50),
 source_type text NOT NULL CHECK (source_type IN ('REPORTED','PRESCRIBED','EXTERNAL')),
 source_ref text CHECK (source_ref IS NULL OR length(btrim(source_ref)) BETWEEN 1 AND 128),
 formulary_entry_id uuid,
 formulary_version bigint,
 reported_text text CHECK (reported_text IS NULL OR length(btrim(reported_text)) BETWEEN 1 AND 400),
 dose_text text CHECK (dose_text IS NULL OR length(btrim(dose_text)) BETWEEN 1 AND 200),
 last_dose_at timestamptz,
 discrepancy boolean NOT NULL,
 discrepancy_note text CHECK (discrepancy_note IS NULL OR length(btrim(discrepancy_note)) BETWEEN 1 AND 400),
 disposition text NOT NULL CHECK (disposition IN ('CONTINUE','CHANGE','STOP','UNRESOLVED')),
 PRIMARY KEY (tenant_id, reconciliation_id, line_no),
 FOREIGN KEY (tenant_id, facility_id, reconciliation_id) REFERENCES medication_reconciliations(tenant_id, facility_id, reconciliation_id),
 CHECK ((formulary_entry_id IS NULL) = (formulary_version IS NULL)),
 CHECK ((formulary_entry_id IS NULL) <> (reported_text IS NULL)),
 CHECK (NOT discrepancy OR discrepancy_note IS NOT NULL)
);
ALTER TABLE medication_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_reconciliations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_reconciliations FROM PUBLIC;
ALTER TABLE medication_reconciliation_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_reconciliation_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_reconciliation_lines FROM PUBLIC;

CREATE TRIGGER medication_recon_lines_append_only BEFORE UPDATE OR DELETE ON medication_reconciliation_lines FOR EACH ROW EXECUTE FUNCTION medication_append_only();
CREATE FUNCTION medication_recon_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'reconciliations are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a reconciliation starts as submitted' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided reconciliation is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.reconciliation_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.prepared_by,NEW.prepared_at,NEW.authorization_ref)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.reconciliation_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.prepared_by,OLD.prepared_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'reconciliation identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.status = 'CONFIRMED' AND EXISTS (SELECT 1 FROM medication_reconciliation_lines l WHERE l.tenant_id = NEW.tenant_id AND l.reconciliation_id = NEW.reconciliation_id AND l.disposition = 'UNRESOLVED') THEN
  RAISE EXCEPTION 'unresolved lines block confirmation' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_recon_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_reconciliations FOR EACH ROW EXECUTE FUNCTION medication_recon_guard();
