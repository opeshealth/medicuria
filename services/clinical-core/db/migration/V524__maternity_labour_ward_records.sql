-- MEDICURIA V524 - maternity records of the wards and maternity drawing (14-wards-maternity): pregnancies, antenatal visits, labours,
-- partograph readings, births and newborn records. Rides the M10 GATED BUILD (Issue #71) like the incident reports (V514): the service
-- refuses every request unless MEDICURIA_M10_ENABLED and a real MEDICURIA_M10_AUTHORIZATION_REF are configured.
-- Additive, authority-free (R524 holds grants and policies). Tenant and facility bound, FORCE row-level security. Clinical records are
-- append-only (visits, readings, births, newborns, background versions, notifications, tag checks): never edited or deleted; a
-- correction is a new entry. The only state change is a labour closing (ACTIVE -> DELIVERED), done by the birth in the same transaction.
-- Audit (M10 nursing audit chain) and the clinical outbox event are written by the service in the same transaction (NursingDb.outbox).
--
-- Hospital settings (AGENTS.md section 4): the partograph warning limits are versioned rows of maternity_settings. Install defaults are
-- the WHO intrapartum care values (fetal heart 110-160 beats per minute normal; more than 5 contractions in 10 minutes is
-- tachysystole). The settings version in force is stamped on each reading and the insert guard RECOMPUTES the alert flag from it.
-- Baby sex is female or male only (owner decision 13 December 2026).

-- ---------------------------------------------------------------- install defaults (the ONLY place they are written)
CREATE FUNCTION maternity_default_fhr_low() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 110 $d$;
CREATE FUNCTION maternity_default_fhr_high() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 160 $d$;
CREATE FUNCTION maternity_default_max_contractions() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$ SELECT 5 $d$;

CREATE TABLE maternity_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 fhr_low integer NOT NULL CHECK (fhr_low BETWEEN 60 AND 200),
 fhr_high integer NOT NULL CHECK (fhr_high BETWEEN 60 AND 240),
 max_contractions integer NOT NULL CHECK (max_contractions BETWEEN 1 AND 10),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (fhr_low < fhr_high)
);

CREATE FUNCTION maternity_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT fhr_low integer, OUT fhr_high integer, OUT max_contractions integer)
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.fhr_low, maternity_default_fhr_low()), COALESCE(s.fhr_high, maternity_default_fhr_high()),
        COALESCE(s.max_contractions, maternity_default_max_contractions())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.fhr_low, w.fhr_high, w.max_contractions FROM maternity_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;

-- ---------------------------------------------------------------- pregnancies and antenatal care
CREATE TABLE maternity_pregnancies (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 pregnancy_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 gravida integer NOT NULL CHECK (gravida BETWEEN 1 AND 30),
 para integer NOT NULL CHECK (para BETWEEN 0 AND 30),
 due_date date NOT NULL,
 blood_group text NOT NULL CHECK (blood_group IN ('O+','O-','A+','A-','B+','B-','AB+','AB-')),
 registered_by uuid NOT NULL,
 registered_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, pregnancy_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (para < gravida + 1)
);
CREATE INDEX maternity_pregnancies_patient_idx ON maternity_pregnancies(tenant_id, facility_id, patient_id, registered_at DESC);

CREATE TABLE maternity_pregnancy_background (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 pregnancy_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 hiv_status text NOT NULL CHECK (hiv_status IN ('NEGATIVE','POSITIVE','NOT_TESTED')),
 risk text CHECK (risk IS NULL OR (risk = btrim(risk) AND length(risk) BETWEEN 1 AND 1000)),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, pregnancy_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, pregnancy_id) REFERENCES maternity_pregnancies(tenant_id, facility_id, pregnancy_id)
);

CREATE TABLE maternity_antenatal_visits (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 visit_id uuid NOT NULL,
 command_id uuid NOT NULL,
 pregnancy_id uuid NOT NULL,
 visited_at timestamptz NOT NULL,
 gestation_weeks integer CHECK (gestation_weeks IS NULL OR gestation_weeks BETWEEN 0 AND 45),
 systolic integer NOT NULL CHECK (systolic BETWEEN 40 AND 300),
 diastolic integer NOT NULL CHECK (diastolic BETWEEN 20 AND 200),
 weight_kg numeric(5,1) NOT NULL CHECK (weight_kg BETWEEN 20 AND 300),
 fundal_height_cm integer NOT NULL CHECK (fundal_height_cm BETWEEN 0 AND 60),
 fetal_heart_rate integer NOT NULL CHECK (fetal_heart_rate BETWEEN 0 AND 260),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 2000)),
 next_visit_on date NOT NULL,
 recorded_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, visit_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, pregnancy_id) REFERENCES maternity_pregnancies(tenant_id, facility_id, pregnancy_id)
);
CREATE INDEX maternity_visits_pregnancy_idx ON maternity_antenatal_visits(tenant_id, facility_id, pregnancy_id, visited_at DESC);

-- ---------------------------------------------------------------- labour and partograph
CREATE TABLE maternity_labours (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 command_id uuid NOT NULL,
 pregnancy_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 bed text NOT NULL CHECK (bed = btrim(bed) AND length(bed) BETWEEN 1 AND 40),
 membranes text NOT NULL CHECK (membranes IN ('INTACT','RUPTURED_CLEAR','RUPTURED_MECONIUM')),
 started_at timestamptz NOT NULL,
 started_by uuid NOT NULL,
 state text NOT NULL CHECK (state IN ('ACTIVE','DELIVERED')),
 closed_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, labour_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, pregnancy_id) REFERENCES maternity_pregnancies(tenant_id, facility_id, pregnancy_id),
 CHECK ((state = 'ACTIVE') = (closed_at IS NULL))
);
CREATE UNIQUE INDEX maternity_labours_one_active ON maternity_labours(tenant_id, facility_id, pregnancy_id) WHERE state = 'ACTIVE';

CREATE TABLE maternity_labour_readings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reading_id uuid NOT NULL,
 command_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 dilation_cm numeric(3,1) NOT NULL CHECK (dilation_cm BETWEEN 0 AND 10),
 fetal_heart_rate integer NOT NULL CHECK (fetal_heart_rate BETWEEN 0 AND 260),
 contractions_per_10 integer NOT NULL CHECK (contractions_per_10 BETWEEN 0 AND 15),
 systolic integer NOT NULL CHECK (systolic BETWEEN 40 AND 300),
 diastolic integer NOT NULL CHECK (diastolic BETWEEN 20 AND 200),
 note text CHECK (note IS NULL OR (note = btrim(note) AND length(note) BETWEEN 1 AND 2000)),
 alert boolean NOT NULL,
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 recorded_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, reading_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, labour_id) REFERENCES maternity_labours(tenant_id, facility_id, labour_id)
);
CREATE INDEX maternity_readings_labour_idx ON maternity_labour_readings(tenant_id, facility_id, labour_id, recorded_at);

-- ---------------------------------------------------------------- births and newborns
CREATE TABLE maternity_births (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 command_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 mother_patient_id uuid NOT NULL,
 born_at timestamptz NOT NULL,
 mode text NOT NULL CHECK (mode IN ('NORMAL','ASSISTED','CAESAREAN')),
 outcome text NOT NULL CHECK (outcome IN ('LIVE_BIRTH','STILLBIRTH')),
 baby_sex text NOT NULL CHECK (baby_sex IN ('F','M')),
 weight_grams integer NOT NULL CHECK (weight_grams BETWEEN 200 AND 7000),
 apgar1 integer NOT NULL CHECK (apgar1 BETWEEN 0 AND 10),
 apgar5 integer NOT NULL CHECK (apgar5 BETWEEN 0 AND 10),
 blood_loss_ml integer NOT NULL CHECK (blood_loss_ml BETWEEN 0 AND 10000),
 placenta_complete boolean NOT NULL,
 perineum text CHECK (perineum IS NULL OR (perineum = btrim(perineum) AND length(perineum) BETWEEN 1 AND 200)),
 recorded_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, birth_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, labour_id),
 FOREIGN KEY (tenant_id, facility_id, labour_id) REFERENCES maternity_labours(tenant_id, facility_id, labour_id)
);
CREATE INDEX maternity_births_time_idx ON maternity_births(tenant_id, facility_id, born_at DESC);

CREATE TABLE maternity_birth_notifications (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 command_id uuid NOT NULL,
 notified_by uuid NOT NULL,
 notified_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, birth_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, birth_id) REFERENCES maternity_births(tenant_id, facility_id, birth_id)
);

-- The baby record number is issued by the service (a local facility number, MAT-<year>-<sequence>) and never typed in. When OHN
-- issues a Health ID it is linked through M01, not stored here.
CREATE TABLE maternity_newborns (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 newborn_id uuid NOT NULL,
 birth_id uuid NOT NULL,
 record_no text NOT NULL CHECK (record_no ~ '^MAT-[0-9]{4}-[0-9]{1,9}$'),
 born_at timestamptz NOT NULL,
 sex text NOT NULL CHECK (sex IN ('F','M')),
 weight_grams integer NOT NULL CHECK (weight_grams BETWEEN 200 AND 7000),
 registered_by uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, newborn_id),
 UNIQUE (tenant_id, facility_id, birth_id),
 UNIQUE (tenant_id, facility_id, record_no),
 FOREIGN KEY (tenant_id, facility_id, birth_id) REFERENCES maternity_births(tenant_id, facility_id, birth_id)
);

CREATE TABLE maternity_newborn_tag_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 check_id uuid NOT NULL,
 command_id uuid NOT NULL,
 newborn_id uuid NOT NULL,
 mother_checked boolean NOT NULL,
 tag_applied boolean NOT NULL,
 checked_by uuid NOT NULL,
 checked_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, check_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, newborn_id) REFERENCES maternity_newborns(tenant_id, facility_id, newborn_id)
);

-- ---------------------------------------------------------------- guards
CREATE FUNCTION maternity_append_only_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 RAISE EXCEPTION 'maternity records are append-only' USING ERRCODE = '23514';
END $g$;
DO $t$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['maternity_settings','maternity_pregnancies','maternity_pregnancy_background','maternity_antenatal_visits',
   'maternity_labour_readings','maternity_births','maternity_birth_notifications','maternity_newborns','maternity_newborn_tag_checks'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION maternity_append_only_guard()', t||'_append_only', t);
 END LOOP;
END $t$;
ALTER TABLE maternity_labours ENABLE ROW LEVEL SECURITY;
ALTER TABLE maternity_labours FORCE ROW LEVEL SECURITY;
REVOKE ALL ON maternity_labours FROM PUBLIC;

-- A labour is never deleted; the only update is ACTIVE -> DELIVERED, and only while a birth row for it exists.
CREATE FUNCTION maternity_labours_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'labours are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'UPDATE' THEN
  IF OLD.state <> 'ACTIVE' OR NEW.state <> 'DELIVERED' OR NEW.closed_at IS NULL
     OR (NEW.tenant_id, NEW.facility_id, NEW.labour_id, NEW.command_id, NEW.pregnancy_id, NEW.patient_id, NEW.bed, NEW.membranes, NEW.started_at, NEW.started_by)
        IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.labour_id, OLD.command_id, OLD.pregnancy_id, OLD.patient_id, OLD.bed, OLD.membranes, OLD.started_at, OLD.started_by)
     OR NOT EXISTS (SELECT 1 FROM maternity_births b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.labour_id = NEW.labour_id) THEN
   RAISE EXCEPTION 'a labour only closes by its recorded birth' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF TG_OP = 'INSERT' AND NEW.state <> 'ACTIVE' THEN RAISE EXCEPTION 'a labour starts active' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_labours_guard BEFORE INSERT OR UPDATE OR DELETE ON maternity_labours FOR EACH ROW EXECUTE FUNCTION maternity_labours_guard();

-- Readings: only on an ACTIVE labour, under the settings in force, and the alert flag must be exactly what those settings give.
CREATE FUNCTION maternity_readings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE cur record;
BEGIN
 IF NOT EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = NEW.tenant_id AND l.facility_id = NEW.facility_id AND l.labour_id = NEW.labour_id AND l.state = 'ACTIVE') THEN
  RAISE EXCEPTION 'readings are recorded only during an active labour' USING ERRCODE = '23514';
 END IF;
 SELECT * INTO cur FROM maternity_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version THEN
  RAISE EXCEPTION 'reading must be made under the maternity settings in force' USING ERRCODE = '40001';
 END IF;
 IF NEW.alert IS DISTINCT FROM (NEW.fetal_heart_rate < cur.fhr_low OR NEW.fetal_heart_rate > cur.fhr_high OR NEW.contractions_per_10 > cur.max_contractions) THEN
  RAISE EXCEPTION 'the reading alert must follow the maternity settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_readings_guard BEFORE INSERT ON maternity_labour_readings FOR EACH ROW EXECUTE FUNCTION maternity_readings_guard();

CREATE FUNCTION maternity_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM maternity_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'maternity settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_settings_guard BEFORE INSERT ON maternity_settings FOR EACH ROW EXECUTE FUNCTION maternity_settings_guard();

-- Births only close an ACTIVE labour of the same mother.
CREATE FUNCTION maternity_births_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = NEW.tenant_id AND l.facility_id = NEW.facility_id AND l.labour_id = NEW.labour_id
                AND l.state = 'ACTIVE' AND l.patient_id = NEW.mother_patient_id) THEN
  RAISE EXCEPTION 'a birth is recorded only on an active labour of the same woman' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $g$;
CREATE TRIGGER maternity_births_guard BEFORE INSERT ON maternity_births FOR EACH ROW EXECUTE FUNCTION maternity_births_guard();

REVOKE ALL ON FUNCTION maternity_default_fhr_low() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_fhr_high() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_default_max_contractions() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_append_only_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_labours_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_readings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION maternity_births_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
