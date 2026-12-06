-- MEDICURIA M30 national laboratory test reference (Cameroon) and the tests each facility offers.
-- Reference only: never active for clinical use; the hospital's own validated test setup (M11 settings) stays
-- the authority for what can be resulted. Both tables are institutional data: rows are never deleted
-- (forbid_institutional_delete from V005); a facility stops offering a test by marking it REMOVED.
BEGIN;
CREATE TABLE medicuria_content.national_lab_reference(
 ref_code varchar(64) PRIMARY KEY CHECK(ref_code ~ '^[A-Za-z0-9._-]{1,64}$'),
 release_label varchar(40) NOT NULL CHECK(release_label ~ '^[A-Za-z0-9._-]{1,40}$'),
 test_fr varchar(500) NOT NULL CHECK(length(btrim(test_fr)) > 0),
 test_en varchar(500),
 discipline_fr varchar(200),
 section_fr varchar(300),
 specimen_fr varchar(500),
 lab_levels text[] NOT NULL DEFAULT '{}',
 source_kinds text[] NOT NULL,
 referral_note varchar(500),
 needs_clarification boolean NOT NULL DEFAULT false,
 source_count int NOT NULL CHECK(source_count >= 1),
 source_record_ids text[] NOT NULL,
 source_urls text[] NOT NULL DEFAULT '{}',
 review_note varchar(1000),
 active_for_clinical_use boolean NOT NULL DEFAULT false CHECK(active_for_clinical_use = false),
 loaded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE medicuria_content.facility_lab_selections(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ref_code varchar(64) NOT NULL REFERENCES medicuria_content.national_lab_reference(ref_code),
 status varchar(10) NOT NULL CHECK(status IN ('SELECTED','REMOVED')),
 selected_by uuid NOT NULL,
 version bigint NOT NULL CHECK(version >= 1),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,ref_code)
);
GRANT SELECT ON medicuria_content.national_lab_reference TO medicuria_content_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_content.facility_lab_selections TO medicuria_content_runtime;
ALTER TABLE medicuria_content.national_lab_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.national_lab_reference FORCE ROW LEVEL SECURITY;
CREATE POLICY nlr_read ON medicuria_content.national_lab_reference FOR SELECT TO medicuria_content_runtime USING (true);
ALTER TABLE medicuria_content.facility_lab_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.facility_lab_selections FORCE ROW LEVEL SECURITY;
CREATE POLICY content_scoped_access ON medicuria_content.facility_lab_selections FOR ALL TO medicuria_content_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE TRIGGER nlr_no_delete BEFORE DELETE ON medicuria_content.national_lab_reference FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fls_no_delete BEFORE DELETE ON medicuria_content.facility_lab_selections FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER nlr_no_truncate BEFORE TRUNCATE ON medicuria_content.national_lab_reference FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fls_no_truncate BEFORE TRUNCATE ON medicuria_content.facility_lab_selections FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
COMMIT;
