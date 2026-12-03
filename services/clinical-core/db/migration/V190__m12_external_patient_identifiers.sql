-- V190 - M12 imaging: explicit mapping of a Medicuria patient to the Patient ID one PACS uses. Additive; authority-free (R190).
-- The Medicuria patient UUID stays the canonical identity. A mapping is proposed by one person and approved by another, and is retired instead of edited.
-- issuer is the Issuer of Patient ID (0010,0021) of the PACS; external_id is the Patient ID (0010,0020).
CREATE TABLE imaging_patient_identifiers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 mapping_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 issuer text NOT NULL CHECK (issuer ~ '^[A-Za-z0-9][A-Za-z0-9 ._:-]{0,63}$'),
 external_id text NOT NULL CHECK (external_id ~ '^[A-Za-z0-9][A-Za-z0-9 ._:/-]{0,62}[A-Za-z0-9]$|^[A-Za-z0-9]$'),
 status text NOT NULL CHECK (status IN ('PROPOSED','ACTIVE','RETIRED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 approved_by uuid,
 approved_at timestamptz,
 retired_by uuid,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, mapping_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((approved_by IS NULL) = (approved_at IS NULL) AND (retired_by IS NULL) = (retired_at IS NULL)),
 CONSTRAINT imaging_patient_identifier_maker_checker CHECK (approved_by IS NULL OR approved_by <> proposed_by),
 CHECK ((status = 'PROPOSED' AND approved_by IS NULL AND retired_by IS NULL) OR (status = 'ACTIVE' AND approved_by IS NOT NULL AND retired_by IS NULL) OR (status = 'RETIRED' AND retired_by IS NOT NULL))
);
-- One patient per external identifier and one identifier per patient, within one issuer.
CREATE UNIQUE INDEX imaging_patient_identifier_one_patient ON imaging_patient_identifiers(tenant_id, facility_id, issuer, external_id) WHERE status = 'ACTIVE';
CREATE UNIQUE INDEX imaging_patient_identifier_one_active ON imaging_patient_identifiers(tenant_id, facility_id, patient_id, issuer) WHERE status = 'ACTIVE';
ALTER TABLE imaging_patient_identifiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_patient_identifiers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_patient_identifiers FROM PUBLIC;

CREATE FUNCTION imaging_patient_identifiers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'PROPOSED' THEN RAISE EXCEPTION 'a patient identifier starts as a proposal' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP = 'DELETE' OR OLD.status = 'RETIRED' OR (OLD.status = 'ACTIVE' AND NEW.status <> 'RETIRED') OR NEW.status = 'PROPOSED'
   OR (OLD.approved_by IS NOT NULL AND (NEW.approved_by, NEW.approved_at) IS DISTINCT FROM (OLD.approved_by, OLD.approved_at))
   OR (NEW.tenant_id, NEW.facility_id, NEW.mapping_id, NEW.command_id, NEW.patient_id, NEW.issuer, NEW.external_id, NEW.proposed_by, NEW.proposed_at)
    IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.mapping_id, OLD.command_id, OLD.patient_id, OLD.issuer, OLD.external_id, OLD.proposed_by, OLD.proposed_at) THEN
  RAISE EXCEPTION 'a patient identifier is approved, then retired, and never edited' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_patient_identifiers_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_patient_identifiers FOR EACH ROW EXECUTE FUNCTION imaging_patient_identifiers_guard();
CREATE TRIGGER imaging_patient_identifiers_no_truncate BEFORE TRUNCATE ON imaging_patient_identifiers FOR EACH STATEMENT EXECUTE FUNCTION imaging_no_truncate();

-- The PACS and worklist connection of one facility is governed configuration (maker and checker, versioned), edited in M12-S05. Credentials stay in the secret store.
ALTER TABLE imaging_config_items DROP CONSTRAINT imaging_config_items_config_kind_check;
ALTER TABLE imaging_config_items ADD CONSTRAINT imaging_config_items_config_kind_check
 CHECK (config_kind IN ('SCREENING_PROTOCOL','REPORT_TEMPLATE','CRITICAL_FINDING_DEFINITION','SCHEDULING_RESOURCE','PACS_CONNECTION'));
-- Tables created after the cell write fence get its trigger at once (the production migrator repeats this after every run).
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;
