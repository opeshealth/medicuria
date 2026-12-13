-- MEDICURIA V507 - shared ward round (nurse and doctor), part of the M10 GATED BUILD (Issue #71). Additive, authority-free (R507 holds grants/policies).
-- Three append-only tables, all tenant and facility bound with FORCE row-level security:
--  * nursing_ward_round_settings: the hospital's ward-round settings, one new version per change (author, time, reason; never updated or deleted).
--    Without a row the install defaults below apply. Owner rule 2026-12-12: every check is a hospital setting with an industry-standard default.
--  * nursing_ward_checks: a check added to one stay by staff, with its reason (3-300 characters). list_version advances by one per stay and is
--    the optimistic version of the stay's check list.
--  * nursing_ward_check_entries: a recorded wound, drip line, falls/skin or incident entry. Never updated or deleted. The settings version in force
--    is stamped on the row and the insert guard RECOMPUTES "worrying" and its reasons from those settings, so the application cannot bypass them.
-- org.medicuria.nursing.WardCheckRules evaluates the same rules in Java; WardRoundPgIntegrationTest proves both agree.

-- ---------------------------------------------------------------- install defaults (the ONLY place they are written)
-- Per-diagnosis checks: "*" = every patient on the round. Default: vital signs only (owner instruction 2026-12-13).
CREATE FUNCTION nursing_ward_round_default_diagnosis_checks() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $d$
 SELECT '{"*":["VITALS"]}'::jsonb
$d$;
-- Worrying answers. Basis (industry practice, recorded in registers/facility-settings.d/ward-round.json):
--  WOUND: signs of infection (redness/swelling, yellow-green slough or pus, malodour), necrotic tissue, dehiscence, severe pain (NRS >= 7).
--  DRIP_LINE: any sign on the Visual Infusion Phlebitis (VIP) score (red, swollen, painful), leakage (infiltration), infusion not running.
--  FALLS_SKIN: high fall risk; red skin (NPIAP/EPUAP category 1 pressure injury) or broken skin (category 2 or worse).
--  INCIDENT: every incident is reported to the doctor or the nurse in charge.
CREATE FUNCTION nursing_ward_round_default_worrying_rules() RETURNS jsonb LANGUAGE sql IMMUTABLE AS $d$
 SELECT '[
  {"kind":"WOUND","field":"look","anyOf":["RED_SWOLLEN","YELLOW_GREEN"],"reason":"WOUND_SIGNS_OF_INFECTION"},
  {"kind":"WOUND","field":"look","anyOf":["BLACK_TISSUE"],"reason":"WOUND_NECROTIC_TISSUE"},
  {"kind":"WOUND","field":"look","anyOf":["OPENED_UP"],"reason":"WOUND_DEHISCENCE"},
  {"kind":"WOUND","field":"exudate","anyOf":["PUS"],"reason":"WOUND_PURULENT_EXUDATE"},
  {"kind":"WOUND","field":"smell","anyOf":["YES"],"reason":"WOUND_MALODOUR"},
  {"kind":"WOUND","field":"pain","atLeast":7,"reason":"WOUND_SEVERE_PAIN"},
  {"kind":"DRIP_LINE","field":"look","anyOf":["RED","SWOLLEN","PAINFUL"],"reason":"DRIP_SITE_PHLEBITIS_SIGNS"},
  {"kind":"DRIP_LINE","field":"look","anyOf":["LEAKING"],"reason":"DRIP_SITE_INFILTRATION"},
  {"kind":"DRIP_LINE","field":"running","anyOf":["NO"],"reason":"DRIP_NOT_RUNNING"},
  {"kind":"FALLS_SKIN","field":"fallRisk","anyOf":["HIGH"],"reason":"HIGH_FALL_RISK"},
  {"kind":"FALLS_SKIN","field":"skin","anyOf":["RED"],"reason":"PRESSURE_INJURY_RED_SKIN"},
  {"kind":"FALLS_SKIN","field":"skin","anyOf":["BROKEN"],"reason":"PRESSURE_INJURY_BROKEN_SKIN"},
  {"kind":"INCIDENT","always":true,"reason":"INCIDENT_REPORTED"}
 ]'::jsonb
$d$;

-- Shape of the settings (Java WardCheckRules also checks field names and choice values against the fixed answer forms).
CREATE FUNCTION nursing_ward_round_settings_valid(p_checks jsonb, p_rules jsonb) RETURNS boolean LANGUAGE plpgsql IMMUTABLE AS $v$
DECLARE k text; v jsonb; r jsonb; keys text[];
 kinds constant text[] := ARRAY['VITALS','PAIN','OXYGEN','BLOOD_SUGAR','FLUIDS','WOUND','DRIP_LINE','FALLS_SKIN','INCIDENT','DOCTOR_REVIEW'];
BEGIN
 IF p_checks IS NULL OR jsonb_typeof(p_checks) <> 'object' OR p_rules IS NULL OR jsonb_typeof(p_rules) <> 'array' THEN RETURN false; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(p_checks)) > 100 OR jsonb_array_length(p_rules) > 60 THEN RETURN false; END IF;
 FOR k, v IN SELECT e.key, e.value FROM jsonb_each(p_checks) e LOOP
  IF k <> '*' AND k !~ '^(ICD-10|ICD-11|SNOMED-CT|LOCAL):[A-Za-z0-9][A-Za-z0-9.\-]{0,31}$' THEN RETURN false; END IF;
  IF jsonb_typeof(v) <> 'array' OR jsonb_array_length(v) > 10 THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v) x WHERE jsonb_typeof(x) <> 'string' OR NOT ((x #>> '{}') = ANY (kinds))) THEN RETURN false; END IF;
  IF (SELECT count(DISTINCT x) FROM jsonb_array_elements(v) x) <> jsonb_array_length(v) THEN RETURN false; END IF;
 END LOOP;
 FOR r IN SELECT x FROM jsonb_array_elements(p_rules) x LOOP
  IF jsonb_typeof(r) <> 'object' THEN RETURN false; END IF;
  IF jsonb_typeof(r->'kind') IS DISTINCT FROM 'string' OR NOT ((r->>'kind') IN ('WOUND','DRIP_LINE','FALLS_SKIN','INCIDENT')) THEN RETURN false; END IF;
  IF jsonb_typeof(r->'reason') IS DISTINCT FROM 'string' OR (r->>'reason') !~ '^[A-Z][A-Z0-9_]{2,63}$' THEN RETURN false; END IF;
  SELECT array_agg(x COLLATE "C" ORDER BY x COLLATE "C") INTO keys FROM jsonb_object_keys(r) x;
  IF keys = ARRAY['always','kind','reason'] THEN
   IF r->'always' IS DISTINCT FROM 'true'::jsonb THEN RETURN false; END IF;
  ELSIF keys = ARRAY['anyOf','field','kind','reason'] THEN
   IF jsonb_typeof(r->'field') IS DISTINCT FROM 'string' OR (r->>'field') !~ '^[a-z][A-Za-z]{1,30}$' THEN RETURN false; END IF;
   IF jsonb_typeof(r->'anyOf') IS DISTINCT FROM 'array' OR jsonb_array_length(r->'anyOf') NOT BETWEEN 1 AND 20 THEN RETURN false; END IF;
   IF EXISTS (SELECT 1 FROM jsonb_array_elements(r->'anyOf') x WHERE jsonb_typeof(x) <> 'string' OR (x #>> '{}') !~ '^[A-Z][A-Z0-9_]{0,40}$') THEN RETURN false; END IF;
  ELSIF keys = ARRAY['atLeast','field','kind','reason'] THEN
   IF jsonb_typeof(r->'field') IS DISTINCT FROM 'string' OR (r->>'field') !~ '^[a-z][A-Za-z]{1,30}$' OR jsonb_typeof(r->'atLeast') IS DISTINCT FROM 'number' THEN RETURN false; END IF;
  ELSE
   RETURN false;
  END IF;
 END LOOP;
 RETURN true;
END $v$;

-- The evaluation of one entry against the rules: the reasons, in rule order and without repeats. Same algorithm as WardCheckRules.evaluate.
CREATE FUNCTION nursing_ward_check_evaluate(p_rules jsonb, p_kind text, p_answers jsonb, OUT worrying boolean, OUT reasons text[]) LANGUAGE plpgsql IMMUTABLE AS $e$
DECLARE r jsonb; hit boolean; f text;
BEGIN
 reasons := ARRAY[]::text[];
 FOR r IN SELECT x.value FROM jsonb_array_elements(p_rules) WITH ORDINALITY AS x(value, n) ORDER BY x.n LOOP
  CONTINUE WHEN r->>'kind' IS DISTINCT FROM p_kind;
  f := r->>'field';
  IF r ? 'always' THEN hit := true;
  ELSIF r ? 'anyOf' THEN hit := jsonb_typeof(p_answers->f) = 'string' AND (r->'anyOf') ? (p_answers->>f);
  ELSIF r ? 'atLeast' THEN hit := jsonb_typeof(p_answers->f) = 'number' AND (p_answers->>f)::numeric >= (r->>'atLeast')::numeric;
  ELSE hit := false;
  END IF;
  IF COALESCE(hit, false) AND NOT ((r->>'reason') = ANY (reasons)) THEN reasons := reasons || (r->>'reason'); END IF;
 END LOOP;
 worrying := cardinality(reasons) > 0;
END $e$;

-- ---------------------------------------------------------------- settings (append-only versions)
CREATE TABLE nursing_ward_round_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 diagnosis_checks jsonb NOT NULL,
 worrying_rules jsonb NOT NULL,
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, settings_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (nursing_ward_round_settings_valid(diagnosis_checks, worrying_rules))
);
ALTER TABLE nursing_ward_round_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_ward_round_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_ward_round_settings FROM PUBLIC;

CREATE FUNCTION nursing_ward_round_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'ward round settings are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM nursing_ward_round_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'ward round settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_ward_round_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_ward_round_settings FOR EACH ROW EXECUTE FUNCTION nursing_ward_round_settings_guard();

-- The settings in force for a facility (version 0 = install defaults). The caller's row scope applies (R507).
CREATE FUNCTION nursing_ward_round_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT diagnosis_checks jsonb, OUT worrying_rules jsonb) LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.diagnosis_checks, nursing_ward_round_default_diagnosis_checks()), COALESCE(s.worrying_rules, nursing_ward_round_default_worrying_rules())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.diagnosis_checks, w.worrying_rules FROM nursing_ward_round_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;

-- ---------------------------------------------------------------- checks added to a stay
CREATE TABLE nursing_ward_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 check_id uuid NOT NULL,
 command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 list_version bigint NOT NULL CHECK (list_version >= 1),
 kind text NOT NULL CHECK (kind IN ('VITALS','PAIN','OXYGEN','BLOOD_SUGAR','FLUIDS','WOUND','DRIP_LINE','FALLS_SKIN','INCIDENT','DOCTOR_REVIEW')),
 reason text NOT NULL CHECK (reason = btrim(reason) AND length(reason) BETWEEN 3 AND 300 AND reason !~ '[[:cntrl:]]'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 added_by uuid NOT NULL,
 added_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, check_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, encounter_id, list_version),
 UNIQUE (tenant_id, facility_id, encounter_id, kind),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX nursing_ward_checks_patient_idx ON nursing_ward_checks(tenant_id, patient_id);
ALTER TABLE nursing_ward_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_ward_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_ward_checks FROM PUBLIC;

CREATE FUNCTION nursing_ward_checks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'ward checks are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.list_version <> COALESCE((SELECT max(w.list_version) FROM nursing_ward_checks w WHERE w.tenant_id = NEW.tenant_id AND w.facility_id = NEW.facility_id AND w.encounter_id = NEW.encounter_id), 0) + 1 THEN
  RAISE EXCEPTION 'ward check list version must advance by one' USING ERRCODE = '23514';
 END IF;
 IF EXISTS (SELECT 1 FROM nursing_ward_checks w WHERE w.tenant_id = NEW.tenant_id AND w.facility_id = NEW.facility_id AND w.encounter_id = NEW.encounter_id AND w.patient_id <> NEW.patient_id) THEN
  RAISE EXCEPTION 'one stay belongs to one patient' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_ward_checks_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_ward_checks FOR EACH ROW EXECUTE FUNCTION nursing_ward_checks_guard();

-- ---------------------------------------------------------------- recorded entries (append-only)
CREATE TABLE nursing_ward_check_entries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 entry_id uuid NOT NULL,
 command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('WOUND','DRIP_LINE','FALLS_SKIN','INCIDENT')),
 recorded_at timestamptz NOT NULL,
 answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object' AND pg_column_size(answers) <= 8192),
 answers_digest text NOT NULL CHECK (answers_digest ~ '^[0-9a-f]{64}$'),
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 worrying boolean NOT NULL,
 reasons text[] NOT NULL CHECK (cardinality(reasons) <= 60 AND worrying = (cardinality(reasons) > 0)
                               AND array_to_string(reasons, ',') ~ '^([A-Z][A-Z0-9_]{2,63}(,[A-Z][A-Z0-9_]{2,63})*)?$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 recorded_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, entry_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (recorded_at <= created_at + interval '2 minutes')   -- device clock drift only; an entry is never dated in the future
);
CREATE INDEX nursing_ward_check_entries_stay_idx ON nursing_ward_check_entries(tenant_id, facility_id, encounter_id, recorded_at);
CREATE INDEX nursing_ward_check_entries_patient_idx ON nursing_ward_check_entries(tenant_id, patient_id);
ALTER TABLE nursing_ward_check_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_ward_check_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_ward_check_entries FROM PUBLIC;

-- Never updated or deleted. On insert the settings in force must be the stamped version, and "worrying" with its reasons must be exactly what
-- those settings give for these answers: the database enforces the hospital setting, not only the Java code.
CREATE FUNCTION nursing_ward_check_entries_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE cur record; ev record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'ward check entries are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO cur FROM nursing_ward_round_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version THEN
  RAISE EXCEPTION 'entry must be evaluated with the ward round settings in force' USING ERRCODE = '40001';
 END IF;
 SELECT * INTO ev FROM nursing_ward_check_evaluate(cur.worrying_rules, NEW.kind, NEW.answers);
 IF ev.worrying IS DISTINCT FROM NEW.worrying OR ev.reasons IS DISTINCT FROM NEW.reasons THEN
  RAISE EXCEPTION 'worrying and its reasons must follow the ward round settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_ward_check_entries_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_ward_check_entries FOR EACH ROW EXECUTE FUNCTION nursing_ward_check_entries_guard();

REVOKE ALL ON FUNCTION nursing_ward_round_default_diagnosis_checks() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_round_default_worrying_rules() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_round_settings_valid(jsonb, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_check_evaluate(jsonb, text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_round_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_round_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_checks_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_check_entries_guard() FROM PUBLIC;

-- The new tables are covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
