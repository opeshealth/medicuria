-- MEDICURIA V514 - patient-safety incident reports (drawings 2/3/4 Incidents), part of the M10 GATED BUILD (Issue #71).
-- Additive, authority-free (R514 holds grants/policies). Append-only, tenant and facility bound, FORCE row-level security:
--  * incident_settings: the hospital's incident settings, one new version per change (author, time, reason; never updated or deleted).
--    Without a row the install defaults below apply: first review due 24 hours after the report; SEVERE and DEATH reports alert the
--    head of department at once (the drawing's rule). Every hospital-varying value is a setting (AGENTS.md section 4).
--  * incident_reports: one row per report, written once and never edited or deleted. Categories and harm levels are the closed
--    vocabularies of the drawings. The settings version in force is stamped on the row, with the review due time it gives and whether
--    the severity alerts at once; the insert guard RECOMPUTES both from the stamped settings version, so the application cannot bypass
--    the hospital's settings. Audit (the M10 nursing audit chain) and the clinical outbox event are written by the service in the same
--    transaction as the report (NursingDb.outbox, events nursing_incident.reported / nursing_incident_settings.changed).
-- The reporter may be hidden from other readers (hide_reporter, as drawn); the actor is still recorded on the row and in the audit chain.
-- encounter_id is a plain reference (the ward-round tables do the same); patient_id is FK-bound to the patient index, unit_id to the
-- facility's wards.

-- ---------------------------------------------------------------- install defaults (the ONLY place they are written)
CREATE FUNCTION incident_default_review_due_hours() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$
 SELECT 24
$d$;
CREATE FUNCTION incident_default_immediate_alert_severities() RETURNS text[] LANGUAGE sql IMMUTABLE AS $d$
 SELECT ARRAY['SEVERE','DEATH']::text[]
$d$;

CREATE FUNCTION incident_settings_valid(p_hours integer, p_severities text[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $v$
 SELECT p_hours BETWEEN 1 AND 720
    AND cardinality(p_severities) BETWEEN 1 AND 4
    AND (SELECT count(*) FROM unnest(p_severities) s WHERE s NOT IN ('NO_HARM','MINOR','MODERATE','SEVERE','DEATH')) = 0
    AND (SELECT count(DISTINCT s) FROM unnest(p_severities) s) = cardinality(p_severities)
$v$;

-- ---------------------------------------------------------------- settings (append-only versions)
CREATE TABLE incident_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 review_due_hours integer NOT NULL,
 immediate_alert_severities text[] NOT NULL,
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, settings_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (incident_settings_valid(review_due_hours, immediate_alert_severities))
);
ALTER TABLE incident_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON incident_settings FROM PUBLIC;

CREATE FUNCTION incident_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'incident settings are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM incident_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'incident settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER incident_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON incident_settings FOR EACH ROW EXECUTE FUNCTION incident_settings_guard();

-- The settings in force for a facility (version 0 = install defaults). The caller's row scope applies (R514).
CREATE FUNCTION incident_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT review_due_hours integer, OUT immediate_alert_severities text[])
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.review_due_hours, incident_default_review_due_hours()),
        COALESCE(s.immediate_alert_severities, incident_default_immediate_alert_severities())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.review_due_hours, w.immediate_alert_severities FROM incident_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;

-- ---------------------------------------------------------------- reports (append-only)
CREATE TABLE incident_reports (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 incident_id uuid NOT NULL,
 command_id uuid NOT NULL,
 category text NOT NULL CHECK (category IN ('MEDICATION_ERROR','PATIENT_FALL','WRONG_PATIENT_OR_RECORD','NEEDLESTICK_INJURY','EQUIPMENT_FAILURE','MISSED_OR_DELAYED_CARE','VIOLENCE_OR_ABUSE','NEAR_MISS','OTHER')),
 severity text NOT NULL CHECK (severity IN ('NO_HARM','MINOR','MODERATE','SEVERE','DEATH')),
 description text NOT NULL CHECK (description = btrim(description) AND length(description) BETWEEN 1 AND 1000 AND description !~ '[[:cntrl:]]'),
 immediate_action text CHECK (immediate_action IS NULL OR (immediate_action = btrim(immediate_action) AND length(immediate_action) BETWEEN 1 AND 1000 AND immediate_action !~ '[[:cntrl:]]')),
 place text CHECK (place IS NULL OR (place = btrim(place) AND length(place) BETWEEN 1 AND 120)),
 unit_id uuid,
 encounter_id uuid,
 patient_id uuid,
 patient_ref text CHECK (patient_ref IS NULL OR (patient_ref = btrim(patient_ref) AND length(patient_ref) BETWEEN 1 AND 64)),
 witness text CHECK (witness IS NULL OR (witness = btrim(witness) AND length(witness) BETWEEN 1 AND 200)),
 occurred_at timestamptz NOT NULL,
 reported_at timestamptz NOT NULL,
 reported_by uuid NOT NULL,
 hide_reporter boolean NOT NULL DEFAULT false,
 status text NOT NULL CHECK (status = 'REPORTED'),
 review_due_at timestamptz NOT NULL,
 immediate_alert boolean NOT NULL,
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, incident_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, unit_id) REFERENCES ward_units(tenant_id, facility_id, ward_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CONSTRAINT incident_reports_patient_ref_agrees CHECK (patient_id IS NULL OR patient_ref IS NULL OR patient_ref = patient_id::text),
 CHECK (occurred_at <= reported_at + interval '2 minutes')
);
CREATE INDEX incident_reports_reporter_idx ON incident_reports(tenant_id, facility_id, reported_by, reported_at DESC);
CREATE INDEX incident_reports_facility_idx ON incident_reports(tenant_id, facility_id, reported_at DESC);
CREATE INDEX incident_reports_patient_idx ON incident_reports(tenant_id, patient_id) WHERE patient_id IS NOT NULL;
ALTER TABLE incident_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE incident_reports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON incident_reports FROM PUBLIC;

-- Never updated or deleted. On insert the settings in force must be the stamped version, and review_due_at / immediate_alert must be
-- exactly what those settings give for this severity and report time: the database enforces the hospital setting, not only the Java code.
CREATE FUNCTION incident_reports_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE cur record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'incident reports are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO cur FROM incident_settings_current(NEW.tenant_id, NEW.facility_id);
 IF cur.version IS DISTINCT FROM NEW.settings_version THEN
  RAISE EXCEPTION 'report must be made under the incident settings in force' USING ERRCODE = '40001';
 END IF;
 IF NEW.review_due_at IS DISTINCT FROM NEW.reported_at + make_interval(hours => cur.review_due_hours)
    OR NEW.immediate_alert IS DISTINCT FROM (NEW.severity = ANY (cur.immediate_alert_severities)) THEN
  RAISE EXCEPTION 'review due time and immediate alert must follow the incident settings' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER incident_reports_guard BEFORE INSERT OR UPDATE OR DELETE ON incident_reports FOR EACH ROW EXECUTE FUNCTION incident_reports_guard();

REVOKE ALL ON FUNCTION incident_default_review_due_hours() FROM PUBLIC;
REVOKE ALL ON FUNCTION incident_default_immediate_alert_severities() FROM PUBLIC;
REVOKE ALL ON FUNCTION incident_settings_valid(integer, text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION incident_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION incident_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION incident_reports_guard() FROM PUBLIC;

-- The new tables are covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
