-- MEDICURIA V1702 (M10 maternity, additive): a low haemoglobin or protein on the urine strip at an antenatal visit prompts the midwife.
-- The limits are a versioned facility setting. Install defaults: haemoglobin below 110 g/L, below 105 g/L in the second trimester (WHO guideline on
-- haemoglobin cutoffs to define anaemia in individuals and populations, 2024); protein from + on the strip (NICE guideline NG133: a strip of 1+ or more is
-- followed by a measurement). Weeks 14 to 27 are the second trimester; without a due date the general limit is used.
-- It is a prompt, not a diagnosis, and not the red warning of V1242: "alert" is unchanged and no message goes to the doctor.
-- The trigger writes both marks from the settings in force, whatever the service sends. Visits recorded before stay empty: not judged.
-- R1702 holds the grants and policies. Undo: U1702.
-- Apply R1702 straight after this file
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE FUNCTION maternity_default_haemoglobin_low_g_l() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 110 $d$;
CREATE FUNCTION maternity_default_haemoglobin_low_second_trimester_g_l() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 105 $d$;
CREATE FUNCTION maternity_default_urine_protein_from() RETURNS text LANGUAGE sql IMMUTABLE AS $d$ SELECT 'PLUS_1' $d$;
CREATE TABLE maternity_antenatal_test_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 haemoglobin_low_g_l integer NOT NULL CHECK (haemoglobin_low_g_l BETWEEN 60 AND 150),
 haemoglobin_low_second_trimester_g_l integer NOT NULL CHECK (haemoglobin_low_second_trimester_g_l BETWEEN 60 AND 150),
 urine_protein_from text NOT NULL CHECK (urine_protein_from IN ('TRACE','PLUS_1','PLUS_2','PLUS_3')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION maternity_antenatal_test_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT haemoglobin_low_g_l integer,
 OUT haemoglobin_low_second_trimester_g_l integer, OUT urine_protein_from text)
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.haemoglobin_low_g_l, maternity_default_haemoglobin_low_g_l()),
        COALESCE(s.haemoglobin_low_second_trimester_g_l, maternity_default_haemoglobin_low_second_trimester_g_l()),
        COALESCE(s.urine_protein_from, maternity_default_urine_protein_from())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.haemoglobin_low_g_l, w.haemoglobin_low_second_trimester_g_l, w.urine_protein_from FROM maternity_antenatal_test_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;
CREATE FUNCTION maternity_antenatal_test_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM maternity_antenatal_test_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'maternity antenatal test settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_antenatal_test_settings_guard BEFORE INSERT ON maternity_antenatal_test_settings FOR EACH ROW EXECUTE FUNCTION maternity_antenatal_test_settings_guard();
CREATE TRIGGER maternity_antenatal_test_settings_append_only BEFORE UPDATE OR DELETE ON maternity_antenatal_test_settings FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard();

ALTER TABLE maternity_antenatal_visits
 ADD COLUMN low_haemoglobin boolean,
 ADD COLUMN protein_found boolean,
 ADD COLUMN test_settings_version bigint;
COMMENT ON COLUMN maternity_antenatal_visits.low_haemoglobin IS 'Haemoglobin below the limit of the hospital at this visit; NULL: not measured, or recorded before V1702';
COMMENT ON COLUMN maternity_antenatal_visits.protein_found IS 'Protein on the urine strip from the grade of the hospital; NULL: not tested, or recorded before V1702';
CREATE FUNCTION maternity_visits_test_prompts() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record; grades text[] := ARRAY['NEGATIVE','TRACE','PLUS_1','PLUS_2','PLUS_3'];
BEGIN
 SELECT * INTO cur FROM maternity_antenatal_test_settings_current(NEW.tenant_id, NEW.facility_id);
 NEW.test_settings_version := cur.version;
 NEW.low_haemoglobin := NEW.haemoglobin_g_dl * 10 < CASE WHEN NEW.gestation_weeks BETWEEN 14 AND 27 THEN cur.haemoglobin_low_second_trimester_g_l ELSE cur.haemoglobin_low_g_l END;
 NEW.protein_found := array_position(grades, NEW.urine_protein) >= array_position(grades, cur.urine_protein_from);
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_visits_test_prompts BEFORE INSERT ON maternity_antenatal_visits FOR EACH ROW EXECUTE FUNCTION maternity_visits_test_prompts();

ALTER TABLE maternity_antenatal_test_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE maternity_antenatal_test_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON maternity_antenatal_test_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_haemoglobin_low_g_l() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_haemoglobin_low_second_trimester_g_l() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_urine_protein_from() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_antenatal_test_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_antenatal_test_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_visits_test_prompts() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
