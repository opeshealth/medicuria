-- MEDICURIA V500 - bedside clinical charts: fluid balance, wound care, child growth, immunisation and labour (partograph and delivery).
-- These tables RECORD what staff observe and give. Nothing here decides anything clinical: there is no threshold, no alert limit and no
-- reference range. The service computes arithmetic totals only (fluid in, out and balance) and the display-only partograph alert and
-- action lines (first dilatation of 4 cm or more, 1 cm per hour, action line 4 hours to the right).
-- The immunisation schedule is facility configuration and ships EMPTY: which vaccines are due at which age is the hospital's clinical
-- content decision, not the software's. Until the hospital records a schedule, no dose is shown as due or overdue.
-- Every record is append-only. A wrong entry is VOIDED once, with a reason and the person who voided it; it is never changed or deleted
-- (guard trigger chart_record_guard). Bounds below are physical plausibility limits for data entry, not clinical limits.
-- Additive only. Authority-free like V494: runtime policies and grants are in db/runtime-authority/R500.
BEGIN;

CREATE FUNCTION public.chart_record_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP IN ('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION '% is append-only: void a record instead', TG_TABLE_NAME USING ERRCODE = '55000';
 END IF;
 IF OLD.voided_at IS NOT NULL THEN
  RAISE EXCEPTION 'a voided % record is final', TG_TABLE_NAME USING ERRCODE = '55000';
 END IF;
 IF NEW.voided_at IS NULL OR NEW.voided_by IS NULL OR NEW.void_reason IS NULL OR NEW.void_command_id IS NULL THEN
  RAISE EXCEPTION 'the only change allowed is a complete void' USING ERRCODE = '55000';
 END IF;
 IF (to_jsonb(NEW) - ARRAY['voided_at','voided_by','void_reason','void_command_id'])
    IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['voided_at','voided_by','void_reason','void_command_id']) THEN
  RAISE EXCEPTION 'a recorded % entry is immutable', TG_TABLE_NAME USING ERRCODE = '55000';
 END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- fluid balance
CREATE TABLE public.chart_fluid_entries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 entry_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 direction text NOT NULL CHECK (direction IN ('INTAKE','OUTPUT')),
 route_code text NOT NULL CHECK (route_code IN ('ORAL','IV','NG','BLOOD','URINE','DRAIN','VOMIT','STOOL','OTHER')),
 volume_ml integer NOT NULL CHECK (volume_ml BETWEEN 1 AND 5000),
 occurred_at timestamptz NOT NULL,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, entry_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES public.hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK ((direction = 'INTAKE' AND route_code IN ('ORAL','IV','NG','BLOOD','OTHER')) OR (direction = 'OUTPUT' AND route_code IN ('URINE','DRAIN','VOMIT','STOOL','NG','OTHER'))),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE INDEX chart_fluid_entries_encounter ON public.chart_fluid_entries (tenant_id, facility_id, encounter_id, occurred_at);
CREATE INDEX fkx_chart_fluid_entries_patient ON public.chart_fluid_entries (tenant_id, patient_id);

-- ---------------------------------------------------------------- wound care
CREATE TABLE public.chart_wounds (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 wound_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 site text NOT NULL CHECK (length(btrim(site)) BETWEEN 2 AND 120),
 wound_type text NOT NULL CHECK (wound_type IN ('PRESSURE_INJURY','SURGICAL','TRAUMATIC','BURN','DIABETIC_FOOT','VENOUS_ULCER','ARTERIAL_ULCER','OTHER')),
 onset_on date,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, wound_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES public.hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE INDEX fkx_chart_wounds_patient ON public.chart_wounds (tenant_id, patient_id);

CREATE TABLE public.chart_wound_assessments (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 assessment_id uuid NOT NULL,
 command_id uuid NOT NULL,
 wound_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 assessed_at timestamptz NOT NULL,
 length_mm integer CHECK (length_mm IS NULL OR length_mm BETWEEN 0 AND 2000),
 width_mm integer CHECK (width_mm IS NULL OR width_mm BETWEEN 0 AND 2000),
 depth_mm integer CHECK (depth_mm IS NULL OR depth_mm BETWEEN 0 AND 500),
 exudate text CHECK (exudate IS NULL OR exudate IN ('NONE','LOW','MODERATE','HEAVY')),
 tissue_type text CHECK (tissue_type IS NULL OR tissue_type IN ('GRANULATION','EPITHELIAL','SLOUGH','NECROTIC','MIXED','OTHER')),
 dressing text CHECK (dressing IS NULL OR length(btrim(dressing)) BETWEEN 1 AND 200),
 next_dressing_due timestamptz,
 photo_ref uuid,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, assessment_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id, wound_id) REFERENCES public.chart_wounds(tenant_id, facility_id, wound_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (num_nonnulls(length_mm, width_mm, depth_mm, exudate, tissue_type, dressing) >= 1),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE INDEX fkx_chart_wound_assessments_wound ON public.chart_wound_assessments (tenant_id, facility_id, wound_id, assessed_at);
CREATE INDEX fkx_chart_wound_assessments_patient ON public.chart_wound_assessments (tenant_id, patient_id);

-- ---------------------------------------------------------------- child growth (raw values only: no WHO reference table exists in the repository)
CREATE TABLE public.chart_growth_measurements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 measurement_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 measured_at timestamptz NOT NULL,
 weight_kg numeric(6,3) CHECK (weight_kg IS NULL OR weight_kg BETWEEN 0.2 AND 250),
 length_cm numeric(4,1) CHECK (length_cm IS NULL OR length_cm BETWEEN 15 AND 250),
 length_position text CHECK (length_position IS NULL OR length_position IN ('LYING','STANDING')),
 head_circumference_cm numeric(4,1) CHECK (head_circumference_cm IS NULL OR head_circumference_cm BETWEEN 15 AND 80),
 muac_cm numeric(4,1) CHECK (muac_cm IS NULL OR muac_cm BETWEEN 5 AND 60),
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, measurement_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES public.hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (num_nonnulls(weight_kg, length_cm, head_circumference_cm, muac_cm) >= 1),
 CHECK (length_position IS NULL OR length_cm IS NOT NULL),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE INDEX fkx_chart_growth_patient ON public.chart_growth_measurements (tenant_id, patient_id, measured_at);

-- ---------------------------------------------------------------- immunisation
-- Facility schedule: EMPTY by default. A retired item is voided (with reason) and kept.
CREATE TABLE public.immunisation_schedule_items (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 command_id uuid NOT NULL,
 vaccine_code text NOT NULL CHECK (vaccine_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'),
 vaccine_display text NOT NULL CHECK (length(btrim(vaccine_display)) BETWEEN 1 AND 120),
 dose_number smallint NOT NULL CHECK (dose_number BETWEEN 1 AND 20),
 due_age_days integer NOT NULL CHECK (due_age_days BETWEEN 0 AND 36500),
 overdue_after_days integer NOT NULL DEFAULT 0 CHECK (overdue_after_days BETWEEN 0 AND 3650),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, item_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES public.hospital_facilities(tenant_id, facility_id),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE UNIQUE INDEX immunisation_schedule_one_active ON public.immunisation_schedule_items (tenant_id, facility_id, vaccine_code, dose_number) WHERE voided_at IS NULL;

CREATE TABLE public.chart_immunisations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dose_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 vaccine_code text NOT NULL CHECK (vaccine_code ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$'),
 vaccine_display text CHECK (vaccine_display IS NULL OR length(btrim(vaccine_display)) BETWEEN 1 AND 120),
 dose_number smallint NOT NULL CHECK (dose_number BETWEEN 1 AND 20),
 administered_on date NOT NULL,
 lot_number text NOT NULL CHECK (length(btrim(lot_number)) BETWEEN 1 AND 40),
 site_code text NOT NULL CHECK (site_code IN ('LEFT_ARM','RIGHT_ARM','LEFT_THIGH','RIGHT_THIGH','MOUTH','NOSE','OTHER')),
 route_code text NOT NULL CHECK (route_code IN ('IM','SC','ID','ORAL','INTRANASAL','OTHER')),
 given_by uuid NOT NULL,
 adverse_event_noted boolean NOT NULL,
 adverse_event_note text CHECK (adverse_event_note IS NULL OR length(btrim(adverse_event_note)) BETWEEN 1 AND 500),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, dose_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES public.hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (adverse_event_note IS NULL OR adverse_event_noted),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE UNIQUE INDEX chart_immunisations_one_active_dose ON public.chart_immunisations (tenant_id, facility_id, patient_id, vaccine_code, dose_number) WHERE voided_at IS NULL;
CREATE INDEX fkx_chart_immunisations_patient ON public.chart_immunisations (tenant_id, patient_id);

-- ---------------------------------------------------------------- labour: episode, partograph, delivery
CREATE TABLE public.chart_labour_episodes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, labour_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES public.hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE UNIQUE INDEX chart_labour_one_active_per_encounter ON public.chart_labour_episodes (tenant_id, facility_id, encounter_id) WHERE voided_at IS NULL;
CREATE INDEX fkx_chart_labour_patient ON public.chart_labour_episodes (tenant_id, patient_id);

CREATE TABLE public.chart_partograph_observations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 observation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 observed_at timestamptz NOT NULL,
 cervix_cm smallint CHECK (cervix_cm IS NULL OR cervix_cm BETWEEN 0 AND 10),
 descent_fifths smallint CHECK (descent_fifths IS NULL OR descent_fifths BETWEEN 0 AND 5),
 contractions_per_10_min smallint CHECK (contractions_per_10_min IS NULL OR contractions_per_10_min BETWEEN 0 AND 10),
 contraction_seconds smallint CHECK (contraction_seconds IS NULL OR contraction_seconds BETWEEN 0 AND 300),
 fetal_heart_rate smallint CHECK (fetal_heart_rate IS NULL OR fetal_heart_rate BETWEEN 0 AND 300),
 liquor text CHECK (liquor IS NULL OR liquor IN ('INTACT','CLEAR','MECONIUM','BLOOD','ABSENT')),
 moulding text CHECK (moulding IS NULL OR moulding IN ('NONE','PLUS1','PLUS2','PLUS3')),
 maternal_pulse smallint CHECK (maternal_pulse IS NULL OR maternal_pulse BETWEEN 0 AND 300),
 systolic_bp smallint CHECK (systolic_bp IS NULL OR systolic_bp BETWEEN 0 AND 300),
 diastolic_bp smallint CHECK (diastolic_bp IS NULL OR diastolic_bp BETWEEN 0 AND 250),
 temperature_c numeric(3,1) CHECK (temperature_c IS NULL OR temperature_c BETWEEN 25 AND 45),
 oxytocin_units_per_litre numeric(4,1) CHECK (oxytocin_units_per_litre IS NULL OR oxytocin_units_per_litre BETWEEN 0 AND 100),
 oxytocin_drops_per_min smallint CHECK (oxytocin_drops_per_min IS NULL OR oxytocin_drops_per_min BETWEEN 0 AND 200),
 drugs_given text CHECK (drugs_given IS NULL OR length(btrim(drugs_given)) BETWEEN 1 AND 300),
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, observation_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id, labour_id) REFERENCES public.chart_labour_episodes(tenant_id, facility_id, labour_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (num_nonnulls(cervix_cm, descent_fifths, contractions_per_10_min, contraction_seconds, fetal_heart_rate, liquor, moulding, maternal_pulse,
                     systolic_bp, diastolic_bp, temperature_c, oxytocin_units_per_litre, oxytocin_drops_per_min, drugs_given) >= 1),
 CHECK ((systolic_bp IS NULL) = (diastolic_bp IS NULL)),
 CHECK (contraction_seconds IS NULL OR contractions_per_10_min IS NOT NULL),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE INDEX fkx_chart_partograph_labour ON public.chart_partograph_observations (tenant_id, facility_id, labour_id, observed_at);
CREATE INDEX fkx_chart_partograph_patient ON public.chart_partograph_observations (tenant_id, patient_id);

CREATE TABLE public.chart_deliveries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 delivery_id uuid NOT NULL,
 command_id uuid NOT NULL,
 labour_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 baby_number smallint NOT NULL CHECK (baby_number BETWEEN 1 AND 8),
 born_at timestamptz NOT NULL,
 mode_code text NOT NULL CHECK (mode_code IN ('SPONTANEOUS_VAGINAL','ASSISTED_VACUUM','ASSISTED_FORCEPS','VAGINAL_BREECH','CAESAREAN','OTHER')),
 outcome text NOT NULL CHECK (outcome IN ('LIVE_BIRTH','STILLBIRTH')),
 sex text NOT NULL CHECK (sex IN ('FEMALE','MALE','UNDETERMINED')),
 birth_weight_g integer CHECK (birth_weight_g IS NULL OR birth_weight_g BETWEEN 100 AND 7000),
 apgar_1 smallint CHECK (apgar_1 IS NULL OR apgar_1 BETWEEN 0 AND 10),
 apgar_5 smallint CHECK (apgar_5 IS NULL OR apgar_5 BETWEEN 0 AND 10),
 apgar_10 smallint CHECK (apgar_10 IS NULL OR apgar_10 BETWEEN 0 AND 10),
 placenta_complete boolean,
 blood_loss_ml integer CHECK (blood_loss_ml IS NULL OR blood_loss_ml BETWEEN 0 AND 10000),
 perineum text CHECK (perineum IS NULL OR perineum IN ('INTACT','FIRST_DEGREE','SECOND_DEGREE','THIRD_DEGREE','FOURTH_DEGREE','EPISIOTOMY','OTHER')),
 attendant_id uuid NOT NULL,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 voided_at timestamptz, voided_by uuid, void_reason text CHECK (void_reason IS NULL OR length(btrim(void_reason)) BETWEEN 3 AND 300), void_command_id uuid,
 PRIMARY KEY (tenant_id, facility_id, delivery_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, void_command_id),
 FOREIGN KEY (tenant_id, facility_id, labour_id) REFERENCES public.chart_labour_episodes(tenant_id, facility_id, labour_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES public.patient_master_index(tenant_id, patient_id),
 CHECK (num_nonnulls(voided_at, voided_by, void_reason, void_command_id) IN (0,4))
);
CREATE UNIQUE INDEX chart_deliveries_one_active_baby ON public.chart_deliveries (tenant_id, facility_id, labour_id, baby_number) WHERE voided_at IS NULL;
CREATE INDEX fkx_chart_deliveries_patient ON public.chart_deliveries (tenant_id, patient_id);

DO $rls$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['chart_fluid_entries','chart_wounds','chart_wound_assessments','chart_growth_measurements','immunisation_schedule_items',
                          'chart_immunisations','chart_labour_episodes','chart_partograph_observations','chart_deliveries'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.chart_record_guard()', t||'_guard', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.chart_record_guard()', t||'_no_truncate', t);
 END LOOP;
END
$rls$;
COMMIT;
