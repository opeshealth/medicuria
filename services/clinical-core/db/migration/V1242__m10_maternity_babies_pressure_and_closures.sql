-- MEDICURIA V1242 - M10 maternity (14-wards-maternity), after V524, V900, V901, V902 and V1181:
--  1. A due date and a blood group may be unknown when the pregnancy is registered; they are added later as a new background version.
--  2. Blood pressure limits: a versioned facility setting. Install defaults: WHO labour care guide, user's manual (2020), section 4, alert column:
--     systolic below 80 or from 140, diastolic from 90 mmHg. The version in force is stamped on each visit, reading and check after birth, and
--     the insert guards recompute the warning from it, with the fetal heart and contraction limits of V524.
--  3. Several babies in one labour: each birth has its baby number, and says whether it is the last one. The labour closes with the last baby.
--     The blood loss warning counts all births of the labour; an incomplete placenta warns with the last baby only.
--  4. A live-born baby is a patient: the newborn record names the patient record M01 made for it. The Health ID stays with OHN.
--  5. Real times: a birth or a reading may be written up later; written_at says when. A birth can be corrected by an added row, stillbirths too.
--  6. A labour may end without a birth here (false labour, sent elsewhere, death before delivery), with a reason. A caesarean call may be withdrawn.
--  7. The check after birth takes blood loss, pressure, pulse and temperature, and is open to a woman who gave birth elsewhere.
--  8. What theatre was told about a caesarean call: one row when theatre has the request.
--  9. One person may confirm a newborn's record by default. The hospital setting of V902 still asks for a second person where it is chosen.
-- Additive, authority-free (R1242 holds grants and policies). FORCE row-level security. Clinical rows are only added to.
BEGIN;

-- ---------------------------------------------------------------- 1. facts not known yet
ALTER TABLE maternity_pregnancies ALTER COLUMN due_date DROP NOT NULL, ALTER COLUMN blood_group DROP NOT NULL;
ALTER TABLE maternity_pregnancy_background
 ADD COLUMN due_date date,
 ADD COLUMN blood_group text CHECK (blood_group IS NULL OR blood_group IN ('O+','O-','A+','A-','B+','B-','AB+','AB-'));
-- Early in a pregnancy the fetal heart is not heard and the height is not measured: empty, never a made-up figure.
ALTER TABLE maternity_antenatal_visits ALTER COLUMN fetal_heart_rate DROP NOT NULL, ALTER COLUMN fundal_height_cm DROP NOT NULL;

-- ---------------------------------------------------------------- 2. blood pressure limits
CREATE FUNCTION maternity_default_systolic_low() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 80 $d$;
CREATE FUNCTION maternity_default_systolic_high() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 140 $d$;
CREATE FUNCTION maternity_default_diastolic_high() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 90 $d$;
CREATE TABLE maternity_pressure_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 systolic_low integer NOT NULL CHECK (systolic_low BETWEEN 50 AND 120),
 systolic_high integer NOT NULL CHECK (systolic_high BETWEEN 100 AND 200),
 diastolic_high integer NOT NULL CHECK (diastolic_high BETWEEN 60 AND 140),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (systolic_low < systolic_high)
);
CREATE FUNCTION maternity_pressure_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT systolic_low integer, OUT systolic_high integer, OUT diastolic_high integer)
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.systolic_low, maternity_default_systolic_low()), COALESCE(s.systolic_high, maternity_default_systolic_high()),
        COALESCE(s.diastolic_high, maternity_default_diastolic_high())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.systolic_low, w.systolic_high, w.diastolic_high FROM maternity_pressure_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;
CREATE FUNCTION maternity_pressure_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM maternity_pressure_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'maternity pressure settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_pressure_settings_guard BEFORE INSERT ON maternity_pressure_settings FOR EACH ROW EXECUTE FUNCTION maternity_pressure_settings_guard();

ALTER TABLE maternity_labour_readings ADD COLUMN pressure_settings_version bigint, ADD COLUMN written_at timestamptz;
ALTER TABLE maternity_antenatal_visits ADD COLUMN alert boolean NOT NULL DEFAULT false, ADD COLUMN settings_version bigint, ADD COLUMN pressure_settings_version bigint;

-- A row that does not name the pressure settings (written by the service of the day before) gets the version in force and the warning they give.
CREATE OR REPLACE FUNCTION maternity_readings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record; bp record; expected boolean;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = NEW.tenant_id AND l.facility_id = NEW.facility_id AND l.labour_id = NEW.labour_id AND l.state = 'ACTIVE') THEN
  RAISE EXCEPTION 'readings are recorded only during an active labour' USING ERRCODE = '23514';
 END IF;
 SELECT * INTO cur FROM maternity_settings_current(NEW.tenant_id, NEW.facility_id);
 SELECT * INTO bp FROM maternity_pressure_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version OR (NEW.pressure_settings_version IS NOT NULL AND bp.version <> NEW.pressure_settings_version) THEN
  RAISE EXCEPTION 'reading must be made under the maternity settings in force' USING ERRCODE = '40001';
 END IF;
 expected := NEW.fetal_heart_rate < cur.fhr_low OR NEW.fetal_heart_rate > cur.fhr_high OR NEW.contractions_per_10 > cur.max_contractions
  OR NEW.systolic < bp.systolic_low OR NEW.systolic >= bp.systolic_high OR NEW.diastolic >= bp.diastolic_high;
 IF NEW.pressure_settings_version IS NULL THEN
  NEW.pressure_settings_version := bp.version; NEW.alert := expected;
 ELSIF NEW.alert IS DISTINCT FROM expected THEN
  RAISE EXCEPTION 'the reading alert must follow the maternity settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;

CREATE FUNCTION maternity_visits_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record; bp record; expected boolean;
BEGIN
 SELECT * INTO cur FROM maternity_settings_current(NEW.tenant_id, NEW.facility_id);
 SELECT * INTO bp FROM maternity_pressure_settings_current(NEW.tenant_id, NEW.facility_id);
 expected := COALESCE(NEW.fetal_heart_rate < cur.fhr_low OR NEW.fetal_heart_rate > cur.fhr_high, false)
  OR NEW.systolic < bp.systolic_low OR NEW.systolic >= bp.systolic_high OR NEW.diastolic >= bp.diastolic_high;
 IF NEW.settings_version IS NULL AND NEW.pressure_settings_version IS NULL THEN
  NEW.settings_version := cur.version; NEW.pressure_settings_version := bp.version; NEW.alert := expected;
  RETURN NEW;
 END IF;
 IF cur.version IS DISTINCT FROM NEW.settings_version OR bp.version IS DISTINCT FROM NEW.pressure_settings_version THEN
  RAISE EXCEPTION 'the visit must be made under the maternity settings in force' USING ERRCODE = '40001';
 END IF;
 IF NEW.alert IS DISTINCT FROM expected THEN
  RAISE EXCEPTION 'the visit warning must follow the maternity settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_visits_guard BEFORE INSERT ON maternity_antenatal_visits FOR EACH ROW EXECUTE FUNCTION maternity_visits_guard();

-- ---------------------------------------------------------------- 3. several babies in one labour
ALTER TABLE maternity_births DROP CONSTRAINT maternity_births_tenant_id_facility_id_labour_id_key;
ALTER TABLE maternity_births
 ADD COLUMN baby_number integer NOT NULL DEFAULT 1 CHECK (baby_number BETWEEN 1 AND 9),
 ADD COLUMN last_baby boolean NOT NULL DEFAULT true,
 ADD COLUMN written_at timestamptz,
 ADD CONSTRAINT maternity_births_baby_number_key UNIQUE (tenant_id, facility_id, labour_id, baby_number);

-- A birth belongs to a labour of the same woman that is open, or already closed by a birth when one more baby was found; babies are numbered in turn.
CREATE OR REPLACE FUNCTION maternity_births_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = NEW.tenant_id AND l.facility_id = NEW.facility_id AND l.labour_id = NEW.labour_id
                AND l.state IN ('ACTIVE','DELIVERED') AND l.patient_id = NEW.mother_patient_id) THEN
  RAISE EXCEPTION 'a birth is recorded only on a labour of the same woman' USING ERRCODE = '23514';
 END IF;
 IF NEW.baby_number <> 1 + (SELECT count(*) FROM maternity_births b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.labour_id = NEW.labour_id) THEN
  RAISE EXCEPTION 'babies of one labour are numbered in turn' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;

CREATE FUNCTION maternity_labour_blood_loss(p_tenant uuid, p_facility uuid, p_labour uuid) RETURNS integer LANGUAGE sql STABLE AS $f$
 SELECT COALESCE(sum(b.blood_loss_ml), 0)::integer FROM maternity_births b WHERE b.tenant_id = p_tenant AND b.facility_id = p_facility AND b.labour_id = p_labour
$f$;
CREATE OR REPLACE FUNCTION maternity_birth_alerts_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record; b record;
BEGIN
 SELECT * INTO cur FROM maternity_birth_alert_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version OR cur.blood_loss_alert_ml IS DISTINCT FROM NEW.blood_loss_alert_ml THEN
  RAISE EXCEPTION 'the birth alert must be made under the settings in force' USING ERRCODE = '40001';
 END IF;
 SELECT x.labour_id, x.placenta_complete, x.last_baby INTO b FROM maternity_births x
  WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.birth_id = NEW.birth_id;
 IF NOT FOUND OR NEW.mother_alert IS DISTINCT FROM (maternity_labour_blood_loss(NEW.tenant_id, NEW.facility_id, b.labour_id) >= cur.blood_loss_alert_ml
    OR (b.last_baby AND NOT b.placenta_complete)) THEN
  RAISE EXCEPTION 'the mother alert must follow the births and the settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;

-- ---------------------------------------------------------------- 4. the baby is a patient
ALTER TABLE maternity_newborns
 ADD COLUMN patient_id uuid,
 ADD CONSTRAINT maternity_newborns_patient_key UNIQUE (tenant_id, patient_id),
 ADD CONSTRAINT maternity_newborns_patient_fk FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id);

-- ---------------------------------------------------------------- 5. corrections of a birth
CREATE TABLE maternity_birth_corrections (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 correction_id uuid NOT NULL,
 command_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 born_at timestamptz NOT NULL,
 baby_sex text NOT NULL CHECK (baby_sex IN ('F','M')),
 weight_grams integer NOT NULL CHECK (weight_grams BETWEEN 200 AND 7000),
 reason text NOT NULL CHECK (reason = btrim(reason) AND length(reason) BETWEEN 3 AND 500),
 corrected_by uuid NOT NULL,
 corrected_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, correction_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, birth_id) REFERENCES maternity_births(tenant_id, facility_id, birth_id),
 CHECK (born_at <= corrected_at)
);
CREATE INDEX maternity_birth_corrections_birth_idx ON maternity_birth_corrections(tenant_id, facility_id, birth_id, corrected_at DESC);

-- ---------------------------------------------------------------- 6. a labour that ends without a birth here; a call withdrawn
CREATE TABLE maternity_labour_closures (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 command_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('NOT_IN_LABOUR','TRANSFERRED_OUT','LEFT_HOSPITAL','DIED_BEFORE_DELIVERY','OPENED_IN_ERROR')),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 1000)),
 closed_by uuid NOT NULL,
 closed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, labour_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, labour_id) REFERENCES maternity_labours(tenant_id, facility_id, labour_id)
);
CREATE TABLE maternity_caesarean_withdrawals (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 call_id uuid NOT NULL,
 command_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason = btrim(reason) AND length(reason) BETWEEN 3 AND 1000),
 withdrawn_by uuid NOT NULL,
 withdrawn_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, call_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, call_id) REFERENCES maternity_caesarean_calls(tenant_id, facility_id, call_id)
);
ALTER TABLE maternity_labours DROP CONSTRAINT maternity_labours_state_check;
ALTER TABLE maternity_labours ADD CONSTRAINT maternity_labours_state_check CHECK (state IN ('ACTIVE','DELIVERED','CLOSED'));
CREATE OR REPLACE FUNCTION maternity_labours_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'labours are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF OLD.state <> 'ACTIVE' OR NEW.state NOT IN ('DELIVERED','CLOSED') OR NEW.closed_at IS NULL
     OR (NEW.tenant_id, NEW.facility_id, NEW.labour_id, NEW.command_id, NEW.pregnancy_id, NEW.patient_id, NEW.bed, NEW.membranes, NEW.started_at, NEW.started_by)
        IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.labour_id, OLD.command_id, OLD.pregnancy_id, OLD.patient_id, OLD.bed, OLD.membranes, OLD.started_at, OLD.started_by)
     OR (NEW.state = 'DELIVERED' AND NOT EXISTS (SELECT 1 FROM maternity_births b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.labour_id = NEW.labour_id AND b.last_baby))
     OR (NEW.state = 'CLOSED' AND NOT EXISTS (SELECT 1 FROM maternity_labour_closures x WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.labour_id = NEW.labour_id)) THEN
   RAISE EXCEPTION 'a labour only closes by its last birth or with a recorded reason' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF TG_OP = 'INSERT' AND NEW.state <> 'ACTIVE' THEN RAISE EXCEPTION 'a labour starts active' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $g$;

-- ---------------------------------------------------------------- 7. the check after birth
ALTER TABLE maternity_postnatal_checks ALTER COLUMN birth_id DROP NOT NULL;
ALTER TABLE maternity_postnatal_checks
 ADD COLUMN pregnancy_id uuid,
 ADD COLUMN blood_loss_ml integer CHECK (blood_loss_ml IS NULL OR blood_loss_ml BETWEEN 0 AND 10000),
 ADD COLUMN systolic integer CHECK (systolic IS NULL OR systolic BETWEEN 40 AND 300),
 ADD COLUMN diastolic integer CHECK (diastolic IS NULL OR diastolic BETWEEN 20 AND 200),
 ADD COLUMN pulse integer CHECK (pulse IS NULL OR pulse BETWEEN 20 AND 250),
 ADD COLUMN temperature_c numeric(3,1) CHECK (temperature_c IS NULL OR temperature_c BETWEEN 30 AND 45),
 ADD COLUMN alert boolean NOT NULL DEFAULT false,
 ADD COLUMN birth_alert_settings_version bigint,
 ADD COLUMN pressure_settings_version bigint,
 ADD CONSTRAINT maternity_postnatal_checks_pregnancy_fk FOREIGN KEY (tenant_id, facility_id, pregnancy_id) REFERENCES maternity_pregnancies(tenant_id, facility_id, pregnancy_id),
 ADD CONSTRAINT maternity_postnatal_checks_one_owner CHECK (num_nonnulls(birth_id, pregnancy_id) = 1),
 ADD CONSTRAINT maternity_postnatal_checks_pressure_pair CHECK ((systolic IS NULL) = (diastolic IS NULL));
CREATE INDEX maternity_postnatal_checks_pregnancy_idx ON maternity_postnatal_checks(tenant_id, facility_id, pregnancy_id, checked_at DESC);
-- Blood lost in the 24 hours before p_at (the window of the WHO definition V901 cites): at the births of the labour and in the checks since.
CREATE FUNCTION maternity_recent_blood_loss(p_tenant uuid, p_facility uuid, p_birth uuid, p_pregnancy uuid, p_at timestamptz) RETURNS integer LANGUAGE sql STABLE AS $f$
 WITH mine AS (SELECT b.birth_id, b.born_at, b.blood_loss_ml FROM maternity_births b WHERE b.tenant_id = p_tenant AND b.facility_id = p_facility
   AND b.labour_id = (SELECT x.labour_id FROM maternity_births x WHERE x.tenant_id = p_tenant AND x.facility_id = p_facility AND x.birth_id = p_birth))
 SELECT (COALESCE((SELECT sum(m.blood_loss_ml) FROM mine m WHERE m.born_at > p_at - interval '24 hours'), 0)
  + COALESCE((SELECT sum(k.blood_loss_ml) FROM maternity_postnatal_checks k WHERE k.tenant_id = p_tenant AND k.facility_id = p_facility
     AND (k.birth_id IN (SELECT m.birth_id FROM mine m) OR k.pregnancy_id = p_pregnancy) AND k.checked_at > p_at - interval '24 hours'), 0))::integer
$f$;
CREATE FUNCTION maternity_postnatal_checks_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE loss record; bp record; expected boolean;
BEGIN
 SELECT * INTO loss FROM maternity_birth_alert_settings_current(NEW.tenant_id, NEW.facility_id);
 SELECT * INTO bp FROM maternity_pressure_settings_current(NEW.tenant_id, NEW.facility_id);
 expected := COALESCE(NEW.systolic < bp.systolic_low OR NEW.systolic >= bp.systolic_high OR NEW.diastolic >= bp.diastolic_high, false)
  OR (COALESCE(NEW.blood_loss_ml, 0) > 0
      AND NEW.blood_loss_ml + maternity_recent_blood_loss(NEW.tenant_id, NEW.facility_id, NEW.birth_id, NEW.pregnancy_id, NEW.checked_at) >= loss.blood_loss_alert_ml);
 IF NEW.birth_alert_settings_version IS NULL AND NEW.pressure_settings_version IS NULL THEN
  NEW.birth_alert_settings_version := loss.version; NEW.pressure_settings_version := bp.version; NEW.alert := expected;
  RETURN NEW;
 END IF;
 IF loss.version IS DISTINCT FROM NEW.birth_alert_settings_version OR bp.version IS DISTINCT FROM NEW.pressure_settings_version THEN
  RAISE EXCEPTION 'the check must be made under the maternity settings in force' USING ERRCODE = '40001';
 END IF;
 IF NEW.alert IS DISTINCT FROM expected THEN
  RAISE EXCEPTION 'the warning of the check must follow the maternity settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_postnatal_checks_guard BEFORE INSERT ON maternity_postnatal_checks FOR EACH ROW EXECUTE FUNCTION maternity_postnatal_checks_guard();

-- ---------------------------------------------------------------- 8. theatre has the request
CREATE TABLE maternity_theatre_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 call_id uuid NOT NULL,
 request_id uuid NOT NULL,
 event_id uuid NOT NULL,
 told_at timestamptz NOT NULL,
 recorded_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, call_id),
 FOREIGN KEY (tenant_id, facility_id, call_id) REFERENCES maternity_caesarean_calls(tenant_id, facility_id, call_id)
);

-- ---------------------------------------------------------------- 9. default: one person may confirm
CREATE OR REPLACE FUNCTION maternity_default_newborn_single_person() RETURNS boolean LANGUAGE sql IMMUTABLE AS $d$ SELECT true $d$;

-- ---------------------------------------------------------------- the message to the doctor: two more kinds
--  * ANTENATAL_ALERT: source_id is the visit. POSTNATAL_ALERT: source_id is the check after birth. note holds the figures.
ALTER TABLE nurse_doctor_reports DROP CONSTRAINT nurse_doctor_reports_kind_check;
ALTER TABLE nurse_doctor_reports ADD CONSTRAINT nurse_doctor_reports_kind_check
 CHECK (kind IN ('DEATH','DOSE_NOT_GIVEN','SIDE_EFFECT','WARD_CONCERN','VITAL_SIGN','ORDER_NOT_DONE','CAESAREAN_CALLED','LABOUR_ALERT','MOTHER_ALERT','ANTENATAL_ALERT','POSTNATAL_ALERT'));
ALTER TABLE nurse_doctor_reports DROP CONSTRAINT nurse_doctor_reports_maternity_check;
ALTER TABLE nurse_doctor_reports ADD CONSTRAINT nurse_doctor_reports_maternity_check
 CHECK (kind NOT IN ('CAESAREAN_CALLED','LABOUR_ALERT','MOTHER_ALERT','ANTENATAL_ALERT','POSTNATAL_ALERT') OR (source_id IS NOT NULL AND note IS NOT NULL));

DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_pressure_settings','maternity_birth_corrections','maternity_labour_closures','maternity_caesarean_withdrawals','maternity_theatre_requests'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard()', t||'_append_only', t);
 END LOOP;
END $t$;
REVOKE ALL ON FUNCTION maternity_default_systolic_low() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_systolic_high() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_diastolic_high() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_pressure_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_pressure_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_visits_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_labour_blood_loss(uuid, uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_recent_blood_loss(uuid, uuid, uuid, uuid, timestamptz) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_postnatal_checks_guard() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
