-- MEDICURIA M30 national medicine reference (Cameroon) and per-facility stock selection.
-- Apply with the DATABASE MIGRATION role. The reference is national, read-only for the runtime and never active for
-- clinical use: a facility's stock selection only becomes formulary content through DRAFT formulary entries, which keep
-- the independent maker-checker approval and separate activation of M30.
BEGIN;

CREATE TABLE medicuria_content.national_drug_reference(
 ref_code varchar(64) PRIMARY KEY CHECK(ref_code ~ '^[A-Za-z0-9._-]{1,64}$'),
 release_label varchar(40) NOT NULL CHECK(release_label ~ '^[A-Za-z0-9._-]{1,40}$'),
 source_kind varchar(8) NOT NULL CHECK(source_kind IN ('LNME','AMM')),
 inn_fr varchar(500) NOT NULL CHECK(length(btrim(inn_fr)) > 0),
 inn_en varchar(500),
 brand_presentation varchar(1000),
 strength varchar(300),
 form varchar(300),
 amm_number varchar(40),
 holder varchar(300),
 facility_tiers text[] NOT NULL DEFAULT '{}',
 therapeutic_class varchar(300),
 authorization_end date,
 source_record_id varchar(120) NOT NULL,
 source_url varchar(500),
 -- the official reference is never itself clinical content
 active_for_clinical_use boolean NOT NULL DEFAULT false CHECK(active_for_clinical_use = false),
 loaded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX ndr_amm ON medicuria_content.national_drug_reference (amm_number) WHERE amm_number IS NOT NULL;

CREATE TABLE medicuria_content.facility_stock_selections(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ref_code varchar(64) NOT NULL REFERENCES medicuria_content.national_drug_reference(ref_code),
 status varchar(10) NOT NULL CHECK(status IN ('SELECTED','REMOVED')),
 source varchar(10) NOT NULL CHECK(source IN ('BROWSE','UPLOAD')),
 upload_line varchar(300),
 selected_by uuid NOT NULL,
 formulary_entry_id uuid,
 version bigint NOT NULL CHECK(version >= 1),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,ref_code),
 FOREIGN KEY(cell_id,facility_id,formulary_entry_id) REFERENCES medicuria_content.formulary_entries(cell_id,facility_id,id)
);
CREATE INDEX fss_status ON medicuria_content.facility_stock_selections (cell_id,facility_id,status);

GRANT SELECT ON medicuria_content.national_drug_reference TO medicuria_content_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_content.facility_stock_selections TO medicuria_content_runtime;

ALTER TABLE medicuria_content.national_drug_reference ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.national_drug_reference FORCE ROW LEVEL SECURITY;
-- national, identical for every facility; the runtime holds SELECT only
CREATE POLICY ndr_read ON medicuria_content.national_drug_reference FOR SELECT TO medicuria_content_runtime USING (true);

ALTER TABLE medicuria_content.facility_stock_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_content.facility_stock_selections FORCE ROW LEVEL SECURITY;
CREATE POLICY content_scoped_access ON medicuria_content.facility_stock_selections FOR ALL TO medicuria_content_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);

-- Institutional data: rows are never deleted. A facility administrator removes a medicine from stock by changing its
-- status to REMOVED (kept with history). Deleting requires an administrator to set medicuria.institutional_delete_by
-- to their own decision reference in the same transaction, as the migration role.
CREATE FUNCTION medicuria_content.forbid_institutional_delete() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF coalesce(current_setting('medicuria.institutional_delete_by',true),'') = '' OR current_user = 'medicuria_content_runtime' THEN
  RAISE EXCEPTION 'm30_institutional_data: % rows are never deleted; mark them REMOVED instead', TG_TABLE_NAME
   USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN OLD;
END $f$;
CREATE TRIGGER ndr_no_delete BEFORE DELETE ON medicuria_content.national_drug_reference
 FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fss_no_delete BEFORE DELETE ON medicuria_content.facility_stock_selections
 FOR EACH ROW EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER ndr_no_truncate BEFORE TRUNCATE ON medicuria_content.national_drug_reference
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
CREATE TRIGGER fss_no_truncate BEFORE TRUNCATE ON medicuria_content.facility_stock_selections
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_content.forbid_institutional_delete();
COMMIT;
