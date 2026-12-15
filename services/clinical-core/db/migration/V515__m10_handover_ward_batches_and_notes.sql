-- MEDICURIA V515 - M10 handover extensions (drawings 2/3/4 Handover): whole-ward batches, role notes and handover settings.
-- GATED BUILD (Issue #71). Additive, authority-free (R515 holds grants/policies). The per-encounter handover (V083) is unchanged in
-- meaning: a whole-ward submission creates one nursing_handovers row per occupied bed of the ward (same SBAR content rules, same
-- one-open-per-encounter rule, same acknowledgement semantics) plus one batch row that groups them; the batch is acknowledged by the
-- designated receiver, which acknowledges every still-open patient record of the batch in the same transaction.
--  * nursing_handover_settings: the hospital's handover settings (append-only versions). Install default: an unaccepted handover or
--    note is escalation-due 12 hours after it was sent. The due time is stamped on the batch/note row from the settings in force and
--    the insert guards recompute it, so the application cannot bypass the setting.
--  * nursing_ward_handovers: the batch header (ward, sender, receiver, shift label, general message, questions). Content is immutable;
--    only the single acknowledgement may be recorded (SUBMITTED -> PARTIALLY_ACKNOWLEDGED -> ACKNOWLEDGED).
--  * nursing_handover_notes: a note to a role (NURSE, DOCTOR, RECEPTION, ...) or a named person, acknowledged by its addressee and
--    never by its sender. Content immutable; only the acknowledgement may be recorded.
-- nursing_handovers gains ward_batch_id / ward_id / stability / todos / waiting_for (all nullable or defaulted, so existing rows and
-- the existing per-encounter submit are untouched); its guard is replaced to cover the new content columns.

CREATE FUNCTION nursing_handover_default_escalation_hours() RETURNS integer LANGUAGE sql IMMUTABLE AS $d$
 SELECT 12
$d$;

-- ---------------------------------------------------------------- settings (append-only versions)
CREATE TABLE nursing_handover_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 settings_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 unaccepted_escalation_hours integer NOT NULL CHECK (unaccepted_escalation_hours BETWEEN 1 AND 720),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, settings_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE nursing_handover_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_settings FROM PUBLIC;

CREATE FUNCTION nursing_handover_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'handover settings are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.version <> COALESCE((SELECT max(s.version) FROM nursing_handover_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1 THEN
  RAISE EXCEPTION 'handover settings version must advance by one' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_settings_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_settings FOR EACH ROW EXECUTE FUNCTION nursing_handover_settings_guard();

-- The settings in force for a facility (version 0 = install default). The caller's row scope applies (R515).
CREATE FUNCTION nursing_handover_settings_current(p_tenant uuid, p_facility uuid, OUT version bigint, OUT unaccepted_escalation_hours integer)
LANGUAGE sql STABLE AS $c$
 SELECT COALESCE(s.version, 0), COALESCE(s.unaccepted_escalation_hours, nursing_handover_default_escalation_hours())
 FROM (SELECT 1) AS one
 LEFT JOIN LATERAL (SELECT w.version, w.unaccepted_escalation_hours FROM nursing_handover_settings w
                    WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1) s ON true
$c$;

-- ---------------------------------------------------------------- whole-ward batches
CREATE TABLE nursing_ward_handovers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 batch_id uuid NOT NULL,
 command_id uuid NOT NULL,
 ward_id uuid NOT NULL,
 sender_id uuid NOT NULL,
 receiver_id uuid NOT NULL,
 sender_shift_id uuid NOT NULL,
 shift_label text CHECK (shift_label IS NULL OR (shift_label = btrim(shift_label) AND length(shift_label) BETWEEN 1 AND 80)),
 general_message text CHECK (general_message IS NULL OR (general_message = btrim(general_message) AND length(general_message) BETWEEN 1 AND 1000)),
 questions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(questions) = 'array' AND jsonb_array_length(questions) <= 20),
 patient_count integer NOT NULL CHECK (patient_count >= 1),
 status text NOT NULL CHECK (status IN ('SUBMITTED','PARTIALLY_ACKNOWLEDGED','ACKNOWLEDGED')),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 submitted_at timestamptz NOT NULL,
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 escalation_due_at timestamptz NOT NULL,
 decision_command_id uuid,
 decided_by uuid,
 decided_at timestamptz,
 decision_shift_id uuid,
 decision_authorization_ref text CHECK (decision_authorization_ref IS NULL OR length(btrim(decision_authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, batch_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, decision_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id),
 CHECK (sender_id <> receiver_id),
 CHECK ((status = 'SUBMITTED') = (decided_by IS NULL AND decided_at IS NULL AND decision_command_id IS NULL AND decision_authorization_ref IS NULL)),
 CHECK (status <> 'ACKNOWLEDGED' OR (decided_by = receiver_id AND decision_shift_id IS NOT NULL))
);
CREATE INDEX nursing_ward_handovers_ward_idx ON nursing_ward_handovers(tenant_id, facility_id, ward_id, submitted_at DESC);
CREATE INDEX nursing_ward_handovers_sender_idx ON nursing_ward_handovers(tenant_id, facility_id, sender_id, submitted_at DESC);
CREATE INDEX nursing_ward_handovers_receiver_idx ON nursing_ward_handovers(tenant_id, facility_id, receiver_id, status);
ALTER TABLE nursing_ward_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_ward_handovers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_ward_handovers FROM PUBLIC;

CREATE FUNCTION nursing_ward_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE cur record;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'ward handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a ward handover starts submitted' USING ERRCODE = '23514'; END IF;
  SELECT * INTO cur FROM nursing_handover_settings_current(NEW.tenant_id, NEW.facility_id);
  IF cur.version IS DISTINCT FROM NEW.settings_version THEN
   RAISE EXCEPTION 'ward handover must be made under the handover settings in force' USING ERRCODE = '40001';
  END IF;
  IF NEW.escalation_due_at IS DISTINCT FROM NEW.submitted_at + make_interval(hours => cur.unaccepted_escalation_hours) THEN
   RAISE EXCEPTION 'escalation due time must follow the handover settings' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 -- UPDATE: content is immutable; only the acknowledgement may advance (SUBMITTED -> PARTIALLY_ACKNOWLEDGED -> ACKNOWLEDGED, or straight to ACKNOWLEDGED)
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.batch_id,NEW.command_id,NEW.ward_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.shift_label,NEW.general_message,NEW.questions,NEW.patient_count,NEW.authorization_ref,NEW.submitted_at,NEW.settings_version,NEW.escalation_due_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.batch_id,OLD.command_id,OLD.ward_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.shift_label,OLD.general_message,OLD.questions,OLD.patient_count,OLD.authorization_ref,OLD.submitted_at,OLD.settings_version,OLD.escalation_due_at) THEN
  RAISE EXCEPTION 'ward handover content is immutable; only the acknowledgement may be recorded' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'SUBMITTED' AND NEW.status IN ('PARTIALLY_ACKNOWLEDGED','ACKNOWLEDGED') THEN
  RETURN NEW; -- the table CHECKs require the decision fields to be set exactly when the status leaves SUBMITTED
 END IF;
 IF OLD.status = 'PARTIALLY_ACKNOWLEDGED' AND NEW.status = 'ACKNOWLEDGED'
    AND ROW(NEW.decided_by,NEW.decided_at,NEW.decision_command_id,NEW.decision_shift_id,NEW.decision_authorization_ref)
        IS NOT DISTINCT FROM ROW(OLD.decided_by,OLD.decided_at,OLD.decision_command_id,OLD.decision_shift_id,OLD.decision_authorization_ref) THEN
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'a decided ward handover cannot change again' USING ERRCODE = '23514';
END $guard$;
CREATE TRIGGER nursing_ward_handovers_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_ward_handovers FOR EACH ROW EXECUTE FUNCTION nursing_ward_handovers_guard();

-- ---------------------------------------------------------------- per-patient rows gain the ward context (additive)
ALTER TABLE nursing_handovers ADD COLUMN ward_batch_id uuid;
ALTER TABLE nursing_handovers ADD COLUMN ward_id uuid;
ALTER TABLE nursing_handovers ADD COLUMN stability text CHECK (stability IS NULL OR stability IN ('STABLE','WATCH','UNSTABLE'));
ALTER TABLE nursing_handovers ADD COLUMN todos jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(todos) = 'array' AND jsonb_array_length(todos) <= 20);
ALTER TABLE nursing_handovers ADD COLUMN waiting_for text CHECK (waiting_for IS NULL OR (waiting_for = btrim(waiting_for) AND length(waiting_for) BETWEEN 1 AND 500));
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_batch_fk FOREIGN KEY (tenant_id, facility_id, ward_batch_id) REFERENCES nursing_ward_handovers(tenant_id, facility_id, batch_id);
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_ward_fk FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id);
CREATE INDEX nursing_handovers_sender_idx ON nursing_handovers(tenant_id, facility_id, sender_id, submitted_at DESC);
CREATE INDEX nursing_handovers_ward_idx ON nursing_handovers(tenant_id, facility_id, ward_id, submitted_at DESC);
CREATE INDEX nursing_handovers_batch_idx ON nursing_handovers(tenant_id, facility_id, ward_batch_id) WHERE ward_batch_id IS NOT NULL;

-- The V083 guard, replaced to cover the new content columns (same decisions, same refusals).
CREATE OR REPLACE FUNCTION nursing_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided handover is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.handover_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.situation,NEW.background,NEW.assessment,NEW.recommendation,NEW.outstanding_task_ids,NEW.authorization_ref,NEW.submitted_at,NEW.ward_batch_id,NEW.ward_id,NEW.stability,NEW.todos,NEW.waiting_for)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.handover_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.situation,OLD.background,OLD.assessment,OLD.recommendation,OLD.outstanding_task_ids,OLD.authorization_ref,OLD.submitted_at,OLD.ward_batch_id,OLD.ward_id,OLD.stability,OLD.todos,OLD.waiting_for) THEN
  RAISE EXCEPTION 'handover content is immutable; only the single decision may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- ---------------------------------------------------------------- role notes
CREATE TABLE nursing_handover_notes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 note_id uuid NOT NULL,
 command_id uuid NOT NULL,
 to_role text NOT NULL CHECK (to_role ~ '^[A-Z][A-Z0-9_]{2,31}$'),
 to_user_id uuid,
 ward_id uuid,
 sender_id uuid NOT NULL,
 body text NOT NULL CHECK (body = btrim(body) AND length(body) BETWEEN 1 AND 1000 AND body !~ '[[:cntrl:]]'),
 status text NOT NULL CHECK (status IN ('OPEN','ACKNOWLEDGED')),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 created_at timestamptz NOT NULL,
 settings_version bigint NOT NULL CHECK (settings_version >= 0),
 escalation_due_at timestamptz NOT NULL,
 ack_command_id uuid,
 acknowledged_by uuid,
 acknowledged_at timestamptz,
 ack_authorization_ref text CHECK (ack_authorization_ref IS NULL OR length(btrim(ack_authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, note_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, ack_command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id),
 CHECK ((status = 'OPEN') = (acknowledged_by IS NULL AND acknowledged_at IS NULL AND ack_command_id IS NULL AND ack_authorization_ref IS NULL)),
 CHECK (status <> 'ACKNOWLEDGED' OR acknowledged_by <> sender_id)
);
CREATE INDEX nursing_handover_notes_role_idx ON nursing_handover_notes(tenant_id, facility_id, to_role, status, created_at DESC);
CREATE INDEX nursing_handover_notes_user_idx ON nursing_handover_notes(tenant_id, facility_id, to_user_id, status, created_at DESC) WHERE to_user_id IS NOT NULL;
CREATE INDEX nursing_handover_notes_sender_idx ON nursing_handover_notes(tenant_id, facility_id, sender_id, created_at DESC);
ALTER TABLE nursing_handover_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_notes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_notes FROM PUBLIC;

CREATE FUNCTION nursing_handover_notes_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE cur record;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handover notes are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'OPEN' THEN RAISE EXCEPTION 'a handover note starts open' USING ERRCODE = '23514'; END IF;
  SELECT * INTO cur FROM nursing_handover_settings_current(NEW.tenant_id, NEW.facility_id);
  IF cur.version IS DISTINCT FROM NEW.settings_version THEN
   RAISE EXCEPTION 'handover note must be made under the handover settings in force' USING ERRCODE = '40001';
  END IF;
  IF NEW.escalation_due_at IS DISTINCT FROM NEW.created_at + make_interval(hours => cur.unaccepted_escalation_hours) THEN
   RAISE EXCEPTION 'escalation due time must follow the handover settings' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.status <> 'OPEN' OR NEW.status <> 'ACKNOWLEDGED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.note_id,NEW.command_id,NEW.to_role,NEW.to_user_id,NEW.ward_id,NEW.sender_id,NEW.body,NEW.authorization_ref,NEW.created_at,NEW.settings_version,NEW.escalation_due_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.note_id,OLD.command_id,OLD.to_role,OLD.to_user_id,OLD.ward_id,OLD.sender_id,OLD.body,OLD.authorization_ref,OLD.created_at,OLD.settings_version,OLD.escalation_due_at) THEN
  RAISE EXCEPTION 'handover note content is immutable; only the single acknowledgement may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_notes_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_notes FOR EACH ROW EXECUTE FUNCTION nursing_handover_notes_guard();

REVOKE ALL ON FUNCTION nursing_handover_default_escalation_hours() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_handover_settings_current(uuid, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_handover_settings_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_ward_handovers_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_handover_notes_guard() FROM PUBLIC;

-- The new tables are covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
