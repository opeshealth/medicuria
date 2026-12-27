-- MEDICURIA V1621 - a hospital adds its own words to three standard lists: what was done about an alert on a measurement (M06), why the scanner was not used
-- when a dose was checked (M09) and the steps of the care of a newborn (M10). The words are settings (consultation_arrival_settings.options: observationAnswers,
-- scanReasons, newbornCare; each a list of {code, en, fr}), empty by default, so nothing changes until an administrator adds one.
--  * the closed list in the CHECK of the three columns becomes the shape of a code; a trigger lets a value in only when it is a standard one or stands in
--    the settings in force. A word taken off the list later stays on the rows that carry it.
--  * the options of the settings may be longer (12000 to 40000 characters), because the lists carry words in two languages.
-- Apply before R1621. Undo: db/undo/U1621, which stops when a row carries a word of the hospital.
BEGIN;
SET LOCAL lock_timeout = '10s';
-- True when the hospital added this code to this list. It has its own search path, so a restore finds the table (V1611).
CREATE FUNCTION hospital_own_word(p_tenant uuid, p_facility uuid, p_list text, p_code text) RETURNS boolean
 LANGUAGE sql STABLE SET search_path = public, pg_temp AS $f$
 SELECT COALESCE((SELECT s.options->p_list @> jsonb_build_array(jsonb_build_object('code', p_code))
  FROM consultation_arrival_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), false)
$f$;
REVOKE ALL ON FUNCTION hospital_own_word(uuid, uuid, text, text) FROM PUBLIC;
-- Arguments of the trigger: the column, the name of the setting, the standard codes separated by commas.
CREATE FUNCTION hospital_own_word_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $g$
DECLARE v text := to_jsonb(NEW)->>TG_ARGV[0];
BEGIN
 IF v IS NULL OR v = ANY (string_to_array(TG_ARGV[2], ',')) THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF v = to_jsonb(OLD)->>TG_ARGV[0] THEN RETURN NEW; END IF;
 END IF;
 IF NOT hospital_own_word(NEW.tenant_id, NEW.facility_id, TG_ARGV[1], v) THEN
  RAISE EXCEPTION 'this code is neither a standard one nor one of the hospital' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
REVOKE ALL ON FUNCTION hospital_own_word_guard() FROM PUBLIC;
-- The closed lists have no name of their own: each is found by a code only it holds.
DO $drop$
DECLARE t record; con text;
BEGIN
 FOR t IN SELECT * FROM (VALUES ('observation_alerts', 'PATIENT_ASSESSED'), ('medication_dose_checks', 'WRISTBAND_UNREADABLE'), ('maternity_newborn_care', 'VITAMIN_K')) x(tab, code) LOOP
  SELECT conname INTO STRICT con FROM pg_constraint
   WHERE conrelid = t.tab::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%' || t.code || '%';
  EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t.tab, con);
 END LOOP;
 SELECT conname INTO STRICT con FROM pg_constraint
  WHERE conrelid = 'consultation_arrival_settings'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%(options)::text%12000%';
 EXECUTE format('ALTER TABLE consultation_arrival_settings DROP CONSTRAINT %I', con);
END $drop$;
ALTER TABLE consultation_arrival_settings ADD CONSTRAINT consultation_arrival_settings_options
 CHECK (jsonb_typeof(options) = 'object' AND length(options::text) <= 40000);
ALTER TABLE observation_alerts ADD CONSTRAINT observation_alerts_action_code_shape
 CHECK (action_code IS NULL OR action_code ~ '^[A-Z][A-Z0-9_]{2,39}$');
ALTER TABLE medication_dose_checks ADD CONSTRAINT medication_dose_checks_scan_reason_shape
 CHECK (scan_unavailable_reason IS NULL OR scan_unavailable_reason ~ '^[A-Z][A-Z0-9_]{2,39}$');
ALTER TABLE maternity_newborn_care ADD CONSTRAINT maternity_newborn_care_care_shape CHECK (care ~ '^[A-Z][A-Z0-9_]{2,39}$');
CREATE TRIGGER observation_alerts_own_word BEFORE INSERT OR UPDATE ON observation_alerts FOR EACH ROW EXECUTE FUNCTION
 hospital_own_word_guard('action_code', 'observationAnswers', 'PATIENT_ASSESSED,MEASUREMENT_REPEATED,CARE_CHANGED,SENIOR_REVIEW_REQUESTED,MEASUREMENT_ENTERED_IN_ERROR');
CREATE TRIGGER medication_dose_checks_own_word BEFORE INSERT OR UPDATE ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION
 hospital_own_word_guard('scan_unavailable_reason', 'scanReasons', 'SCANNER_UNAVAILABLE,WRISTBAND_UNREADABLE,PRODUCT_CODE_UNREADABLE,VERIFICATION_SERVICE_UNAVAILABLE');
CREATE TRIGGER maternity_newborn_care_own_word BEFORE INSERT OR UPDATE ON maternity_newborn_care FOR EACH ROW EXECUTE FUNCTION
 hospital_own_word_guard('care', 'newbornCare', 'VITAMIN_K,EYE_CARE,BREASTFEEDING,BCG,POLIO_0,HEPATITIS_B');
COMMIT;
