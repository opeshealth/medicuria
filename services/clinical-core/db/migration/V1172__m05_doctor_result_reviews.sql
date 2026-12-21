-- MEDICURIA V1172 - M05: what a doctor did after reading a result (2-doctor.html, Results inbox: "What did you do?", "Acknowledge and record",
-- "Mark reviewed", and the tab Reviewed). Additive, authority-free (R1172 holds the grants and policies).
-- One append-only row per doctor and per version of a result. The clinical acknowledgement itself stays with its owner: the laboratory
-- (critical notification, report acknowledgement) and imaging (critical alert, report acknowledgement). This row never replaces it.
--   source       LAB, LAB_CRITICAL (source_id = the laboratory order), IMAGING (the imaging request), BLOOD (the blood bank result)
--   version_ref  the version that was read: laboratory report, critical notification or imaging report version. A corrected report is a new
--                version, so it comes back to the doctor's list. NULL when the owner gives no version.
-- source_id and version_ref are other modules' ids, so they are no foreign keys. The audit row is written in the same transaction (V051).
BEGIN;

CREATE TABLE doctor_result_reviews (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 review_id uuid NOT NULL,
 command_id uuid NOT NULL,
 source text NOT NULL CHECK (source IN ('LAB','LAB_CRITICAL','IMAGING','BLOOD')),
 source_id uuid NOT NULL,
 version_ref uuid,
 patient_id uuid NOT NULL,
 result_name varchar(200) NOT NULL CHECK (length(btrim(result_name)) >= 1),
 critical boolean NOT NULL,
 -- a code of the hospital's list doctorDesk.reviewActions (V1173)
 action_code text CHECK (action_code IS NULL OR action_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reviewed_by uuid NOT NULL,
 reviewed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, review_id),
 UNIQUE (tenant_id, facility_id, command_id),
 -- one review per doctor and version: a second press never makes a second row
 UNIQUE NULLS NOT DISTINCT (tenant_id, facility_id, reviewed_by, source, source_id, version_ref),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 -- a critical result always says what was done
 CHECK (NOT critical OR action_code IS NOT NULL),
 CHECK (source <> 'LAB_CRITICAL' OR critical)
);
CREATE INDEX doctor_result_reviews_mine_idx ON doctor_result_reviews (tenant_id, facility_id, reviewed_by, reviewed_at DESC, review_id);
CREATE INDEX doctor_result_reviews_patient_idx ON doctor_result_reviews (tenant_id, patient_id);

CREATE FUNCTION doctor_result_reviews_frozen() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'result reviews are append-only' USING ERRCODE = '23514'; END $guard$;
CREATE TRIGGER doctor_result_reviews_frozen BEFORE UPDATE OR DELETE ON doctor_result_reviews FOR EACH ROW EXECUTE FUNCTION doctor_result_reviews_frozen();

ALTER TABLE doctor_result_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE doctor_result_reviews FORCE ROW LEVEL SECURITY;
REVOKE ALL ON doctor_result_reviews FROM PUBLIC;
REVOKE ALL ON FUNCTION doctor_result_reviews_frozen() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
