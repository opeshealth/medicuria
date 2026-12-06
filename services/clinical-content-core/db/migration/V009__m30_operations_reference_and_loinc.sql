-- MEDICURIA M30 hospital-operations reference (Cameroon master catalogue 2026-12-06): fee labels, appointment
-- services, staff titles and historical consultation keys, plus LOINC candidates for national lab tests.
-- Reference only. Prices, payers, charge codes and LOINC mappings are decided by the facility elsewhere;
-- a LOINC candidate is never applied automatically. Institutional data: never deleted (V005 trigger).
BEGIN;
CREATE TABLE medicuria_content.national_operations_reference(
 ref_code varchar(64) PRIMARY KEY CHECK(ref_code ~ '^[A-Za-z0-9._-]{1,64}$'),
 release_label varchar(40) NOT NULL CHECK(release_label ~ '^[A-Za-z0-9._-]{1,40}$'),
 ref_kind varchar(20) NOT NULL CHECK(ref_kind IN ('FEE_LABEL','SERVICE','STAFF_TITLE','HISTORICAL_KEY')),
 label_en varchar(500) NOT NULL CHECK(length(btrim(label_en)) > 0),
 label_fr varchar(500),
 category varchar(200),
 source_label varchar(500),
 organisation varchar(300),
 detail varchar(1000),
 review_note varchar(1000),
 source_url varchar(500),
 active_for_clinical_use boolean NOT NULL DEFAULT false CHECK(active_for_clinical_use = false),
 loaded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE medicuria_content.facility_operations_selections(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ref_code varchar(64) NOT NULL REFERENCES medicuria_content.national_operations_reference(ref_code),
 status varchar(10) NOT NULL CHECK(status IN ('SELECTED','REMOVED')),
 selected_by uuid NOT NULL,
 version bigint NOT NULL CHECK(version >= 1),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,ref_code)
);
CREATE TABLE medicuria_content.national_lab_loinc_candidate(
 candidate_id varchar(64) PRIMARY KEY,
 lab_ref_code varchar(64) NOT NULL REFERENCES medicuria_content.national_lab_reference(ref_code),
 loinc_code varchar(20) NOT NULL CHECK(loinc_code ~ '^[0-9]{1,7}-[0-9]$'),
 loinc_version varchar(20) NOT NULL,
 loinc_display_en varchar(500) NOT NULL,
 mapping_scope varchar(60),
 example_units varchar(120),
 selection_criteria varchar(1000),
 mapping_status varchar(60) NOT NULL,
 loinc_url varchar(300),
 active_for_clinical_use boolean NOT NULL DEFAULT false CHECK(active_for_clinical_use = false)
);
CREATE INDEX nllc_lab_idx ON medicuria_content.national_lab_loinc_candidate(lab_ref_code);
GRANT SELECT ON medicuria_content.national_operations_reference, medicuria_content.national_lab_loinc_candidate TO medicuria_content_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_content.facility_operations_selections TO medicuria_content_runtime;
ALTER TABLE medicuria_content.national_operations_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.national_operations_reference FORCE ROW LEVEL SECURITY;
CREATE POLICY nor_read ON medicuria_content.national_operations_reference FOR SELECT TO medicuria_content_runtime USING (true);
ALTER TABLE medicuria_content.national_lab_loinc_candidate ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.national_lab_loinc_candidate FORCE ROW LEVEL SECURITY;
CREATE POLICY nllc_read ON medicuria_content.national_lab_loinc_candidate FOR SELECT TO medicuria_content_runtime USING (true);
ALTER TABLE medicuria_content.facility_operations_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.facility_operations_selections FORCE ROW LEVEL SECURITY;
CREATE POLICY content_scoped_access ON medicuria_content.facility_operations_selections FOR ALL TO medicuria_content_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE TRIGGER nor_no_delete BEFORE DELETE ON medicuria_content.national_operations_reference FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fos_no_delete BEFORE DELETE ON medicuria_content.facility_operations_selections FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER nllc_no_delete BEFORE DELETE ON medicuria_content.national_lab_loinc_candidate FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER nor_no_truncate BEFORE TRUNCATE ON medicuria_content.national_operations_reference FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fos_no_truncate BEFORE TRUNCATE ON medicuria_content.facility_operations_selections FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER nllc_no_truncate BEFORE TRUNCATE ON medicuria_content.national_lab_loinc_candidate FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
COMMIT;
