-- MEDICURIA V1175 - M10 handover number, shift, general message and drafts (2-doctor.html, menu "Handover").
-- GATED BUILD (Issue #71). Additive, authority-free (R1175 holds grants and policies).
--  * nursing_handover_sends: what one person sent to one receiver at one time. It carries the drawn number (HO-...), the shift and the general
--    message. The database gives the number, one sequence per hospital. Rows are never changed. Every new handover row (V083, one per
--    patient) points at its send, so the patients of one handover share the number. Handovers written before V1175 have no number.
--  * nursing_handover_drafts: the handover a person is still writing. One draft per person. Only its author can read or write it (R1175).
--    content is NULL once the handover was sent. A draft is not a record of care: nothing is handed over by it.
--  * Background and Assessment may be empty: the drawing asks only for "Situation *" and "What to do *", and the whole-ward handover (V515)
--    already stores an empty text for them. Situation and what to do stay required.

CREATE TABLE nursing_handover_sends (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 send_id uuid NOT NULL,
 handover_number bigint NOT NULL CHECK (handover_number >= 1),
 sender_id uuid NOT NULL,
 receiver_id uuid NOT NULL,
 shift_label text CHECK (shift_label IS NULL OR (shift_label = btrim(shift_label) AND length(shift_label) BETWEEN 1 AND 80)),
 general_message text CHECK (general_message IS NULL OR (general_message = btrim(general_message) AND length(general_message) BETWEEN 1 AND 1000)),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 sent_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, send_id),
 UNIQUE (tenant_id, facility_id, handover_number),
 UNIQUE (tenant_id, facility_id, send_id, sender_id, receiver_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (sender_id <> receiver_id)
);
ALTER TABLE nursing_handover_sends ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_sends FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_sends FROM PUBLIC;

-- The number is given here, never by the caller. The lock makes two handovers sent at the same moment take different numbers.
CREATE FUNCTION nursing_handover_sends_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'a sent handover is never changed or deleted' USING ERRCODE = '23514'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('nursing_handover_sends:' || NEW.tenant_id::text || ':' || NEW.facility_id::text, 0));
 NEW.handover_number := COALESCE((SELECT max(s.handover_number) FROM nursing_handover_sends s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id), 0) + 1;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_sends_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_sends FOR EACH ROW EXECUTE FUNCTION nursing_handover_sends_guard();
REVOKE ALL ON FUNCTION nursing_handover_sends_guard() FROM PUBLIC;

-- Each patient's handover points at its send; the sender and the receiver must be the same people.
ALTER TABLE nursing_handovers ADD COLUMN send_id uuid;
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_send_fk FOREIGN KEY (tenant_id, facility_id, send_id, sender_id, receiver_id)
 REFERENCES nursing_handover_sends(tenant_id, facility_id, send_id, sender_id, receiver_id);
CREATE INDEX nursing_handovers_send_idx ON nursing_handovers(tenant_id, facility_id, send_id) WHERE send_id IS NOT NULL;

ALTER TABLE nursing_handovers DROP CONSTRAINT nursing_handovers_background_check;
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_background_check CHECK (length(background) <= 1000);
ALTER TABLE nursing_handovers DROP CONSTRAINT nursing_handovers_assessment_check;
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_assessment_check CHECK (length(assessment) <= 1000);

-- The V515 guard, replaced to cover send_id, and due_dose_ids again (V497 covered it). Same decisions, same refusals.
CREATE OR REPLACE FUNCTION nursing_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided handover is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.handover_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.situation,NEW.background,NEW.assessment,NEW.recommendation,NEW.outstanding_task_ids,NEW.authorization_ref,NEW.submitted_at,NEW.due_dose_ids,NEW.ward_batch_id,NEW.ward_id,NEW.stability,NEW.todos,NEW.waiting_for,NEW.send_id)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.handover_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.situation,OLD.background,OLD.assessment,OLD.recommendation,OLD.outstanding_task_ids,OLD.authorization_ref,OLD.submitted_at,OLD.due_dose_ids,OLD.ward_batch_id,OLD.ward_id,OLD.stability,OLD.todos,OLD.waiting_for,OLD.send_id) THEN
  RAISE EXCEPTION 'handover content is immutable; only the single decision may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

CREATE TABLE nursing_handover_drafts (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 author_id uuid NOT NULL,
 draft_id uuid NOT NULL,
 revision bigint NOT NULL CHECK (revision >= 1),
 content jsonb CHECK (content IS NULL OR (jsonb_typeof(content) = 'object' AND octet_length(content::text) <= 131072)),
 content_digest text NOT NULL CHECK (content_digest ~ '^[0-9a-f]{64}$'),
 last_command_id uuid NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 saved_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, author_id),
 UNIQUE (tenant_id, facility_id, draft_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE nursing_handover_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_drafts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_drafts FROM PUBLIC;

CREATE FUNCTION nursing_handover_drafts_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a handover draft is emptied, never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.revision <> 1 THEN RAISE EXCEPTION 'a handover draft starts at revision 1' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.revision <> OLD.revision + 1 OR ROW(NEW.tenant_id,NEW.facility_id,NEW.author_id,NEW.draft_id) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.author_id,OLD.draft_id) THEN
  RAISE EXCEPTION 'handover draft revision must advance by one and keep its author' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_drafts_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_drafts FOR EACH ROW EXECUTE FUNCTION nursing_handover_drafts_guard();
REVOKE ALL ON FUNCTION nursing_handover_drafts_guard() FROM PUBLIC;

-- The new tables are covered by the M39 cell write fence (V145), same idempotent attach call as V610.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
