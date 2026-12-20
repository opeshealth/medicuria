-- MEDICURIA V711 - M03 emergency settings (drawing 10-emergency.html "Emergency settings": Observation beds, Arrival and outcome). Facility settings
-- emergency.observation_beds, emergency.arrival_modes and emergency.common_concerns (registers/facility-settings.d/emergency.json). Without a
-- row the install defaults of emergency_settings_default() apply. Each change is a new version with author, time and reason (the table is its
-- own audit trail, as V504/V660), append-only, applied to the next action at once. V710 case events check arrival modes and observation beds
-- against the version in force (org.medicuria.triage.EmergencyCaseEvents).
CREATE TABLE emergency_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 observation_beds text[] NOT NULL CHECK (cardinality(observation_beds) <= 60),
 arrival_modes text[] NOT NULL CHECK (cardinality(arrival_modes) BETWEEN 1 AND 30),
 common_concerns text[] NOT NULL CHECK (cardinality(common_concerns) <= 60),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
-- Install defaults: four observation bed labels, the arrival modes common in Cameroonian emergency departments, no preset concerns.
CREATE FUNCTION emergency_settings_default() RETURNS TABLE(observation_beds text[], arrival_modes text[], common_concerns text[]) LANGUAGE sql IMMUTABLE AS $d$
 SELECT ARRAY['OBS 1','OBS 2','OBS 3','OBS 4'], ARRAY['WALK_IN','AMBULANCE','PRIVATE_VEHICLE','POLICE','REFERRAL','OTHER'], ARRAY[]::text[]
$d$;
CREATE FUNCTION emergency_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE v text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'emergency settings are append-only' USING ERRCODE = '23514'; END IF;
 FOREACH v IN ARRAY NEW.observation_beds || NEW.arrival_modes LOOP
  IF v IS NULL OR v !~ '^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$' THEN RAISE EXCEPTION 'invalid emergency setting value' USING ERRCODE = '23514'; END IF;
 END LOOP;
 FOREACH v IN ARRAY NEW.common_concerns LOOP
  IF v IS NULL OR v <> btrim(v) OR length(v) NOT BETWEEN 1 AND 120 THEN RAISE EXCEPTION 'invalid emergency concern' USING ERRCODE = '23514'; END IF;
 END LOOP;
 RETURN NEW;
END $guard$;
CREATE TRIGGER emergency_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON emergency_settings FOR EACH ROW EXECUTE FUNCTION emergency_settings_guard();
ALTER TABLE emergency_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON emergency_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION emergency_settings_guard() FROM PUBLIC;

-- The database checks what the Java service checks: an arrival mode and an observation bed are values of the settings in force.
CREATE OR REPLACE FUNCTION emergency_case_event_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE beds text[]; modes text[];
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'emergency case events are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.kind IN ('ARRIVAL_MODE','OBS_BED') THEN
  SELECT s.observation_beds, s.arrival_modes INTO beds, modes FROM emergency_settings s
   WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id ORDER BY s.version DESC LIMIT 1;
  IF beds IS NULL THEN SELECT d.observation_beds, d.arrival_modes INTO beds, modes FROM emergency_settings_default() d; END IF;
  IF NEW.kind = 'ARRIVAL_MODE' AND NOT NEW.code = ANY(modes) THEN RAISE EXCEPTION 'arrival mode is not a hospital setting' USING ERRCODE = '23514'; END IF;
  IF NEW.kind = 'OBS_BED' AND NOT NEW.code = ANY(beds) THEN RAISE EXCEPTION 'observation bed is not a hospital setting' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION emergency_case_event_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
