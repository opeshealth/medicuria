-- MEDICURIA M30 national imaging examination reference (Cameroon) and the examinations each facility offers.
-- Reference only: never active for clinical use. Both tables are institutional data: rows are never deleted
-- (forbid_institutional_delete from V005); a facility stops offering an examination by marking it REMOVED.
BEGIN;
CREATE TABLE medicuria_content.national_imaging_reference(
 ref_code varchar(64) PRIMARY KEY CHECK(ref_code ~ '^[A-Za-z0-9._-]{1,64}$'),
 release_label varchar(40) NOT NULL CHECK(release_label ~ '^[A-Za-z0-9._-]{1,40}$'),
 exam_en varchar(500) NOT NULL CHECK(length(btrim(exam_en)) > 0),
 exam_fr varchar(500),
 modality varchar(120) NOT NULL,
 entry_kind varchar(60) NOT NULL,
 needs_clarification boolean NOT NULL DEFAULT false,
 source_count int NOT NULL CHECK(source_count >= 1),
 source_record_ids text[] NOT NULL,
 source_urls text[] NOT NULL DEFAULT '{}',
 review_note varchar(1000),
 active_for_clinical_use boolean NOT NULL DEFAULT false CHECK(active_for_clinical_use = false),
 loaded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE medicuria_content.facility_imaging_selections(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ref_code varchar(64) NOT NULL REFERENCES medicuria_content.national_imaging_reference(ref_code),
 status varchar(10) NOT NULL CHECK(status IN ('SELECTED','REMOVED')),
 selected_by uuid NOT NULL,
 version bigint NOT NULL CHECK(version >= 1),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,ref_code)
);
GRANT SELECT ON medicuria_content.national_imaging_reference TO medicuria_content_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_content.facility_imaging_selections TO medicuria_content_runtime;
ALTER TABLE medicuria_content.national_imaging_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.national_imaging_reference FORCE ROW LEVEL SECURITY;
CREATE POLICY nir_read ON medicuria_content.national_imaging_reference FOR SELECT TO medicuria_content_runtime USING (true);
ALTER TABLE medicuria_content.facility_imaging_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.facility_imaging_selections FORCE ROW LEVEL SECURITY;
CREATE POLICY content_scoped_access ON medicuria_content.facility_imaging_selections FOR ALL TO medicuria_content_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE TRIGGER nir_no_delete BEFORE DELETE ON medicuria_content.national_imaging_reference FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fis_no_delete BEFORE DELETE ON medicuria_content.facility_imaging_selections FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER nir_no_truncate BEFORE TRUNCATE ON medicuria_content.national_imaging_reference FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fis_no_truncate BEFORE TRUNCATE ON medicuria_content.facility_imaging_selections FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
COMMIT;
