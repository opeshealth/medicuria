-- MEDICURIA V611 - M10 handover questions (drawings "Questions" / "Ask before accepting").
-- GATED BUILD (Issue #71). Additive, authority-free (R611 holds grants/policies).
-- The DESIGNATED receiver of a handover asks a question; the SENDER answers it, once. Question and answer are immutable once written,
-- nothing is deleted. Nobody answers their own question (the receiver is never the sender: V083 CHECK).
CREATE TABLE nursing_handover_questions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 question_id uuid NOT NULL,
 command_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 asked_by uuid NOT NULL,
 question text NOT NULL CHECK (question = btrim(question) AND length(question) BETWEEN 1 AND 1000 AND question !~ '[[:cntrl:]]'),
 asked_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 answer text CHECK (answer IS NULL OR (answer = btrim(answer) AND length(answer) BETWEEN 1 AND 1000 AND answer !~ '[[:cntrl:]]')),
 answer_command_id uuid,
 answered_by uuid,
 answered_at timestamptz,
 answer_authorization_ref text CHECK (answer_authorization_ref IS NULL OR length(btrim(answer_authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, question_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, answer_command_id),
 FOREIGN KEY (tenant_id, facility_id, handover_id) REFERENCES nursing_handovers(tenant_id, facility_id, handover_id),
 CHECK ((answer IS NULL) = (answered_by IS NULL AND answered_at IS NULL AND answer_command_id IS NULL AND answer_authorization_ref IS NULL)),
 CHECK (answered_by IS NULL OR answered_by <> asked_by)
);
CREATE INDEX nursing_handover_questions_ho_idx ON nursing_handover_questions(tenant_id, facility_id, handover_id, asked_at);
ALTER TABLE nursing_handover_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_questions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_questions FROM PUBLIC;

CREATE FUNCTION nursing_handover_questions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE ho record;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handover questions are never deleted' USING ERRCODE = '23514'; END IF;
 SELECT sender_id, receiver_id INTO ho FROM nursing_handovers
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND handover_id = NEW.handover_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'handover not found' USING ERRCODE = '23503'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.answer IS NOT NULL THEN RAISE EXCEPTION 'a question starts unanswered' USING ERRCODE = '23514'; END IF;
  IF NEW.asked_by <> ho.receiver_id THEN RAISE EXCEPTION 'only the designated receiver asks' USING ERRCODE = '42501'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.answer IS NOT NULL OR NEW.answer IS NULL OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.question_id,NEW.command_id,NEW.handover_id,NEW.asked_by,NEW.question,NEW.asked_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.question_id,OLD.command_id,OLD.handover_id,OLD.asked_by,OLD.question,OLD.asked_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'a question is immutable; only the single answer may be recorded' USING ERRCODE = '23514';
 END IF;
 IF NEW.answered_by <> ho.sender_id THEN RAISE EXCEPTION 'only the sender answers' USING ERRCODE = '42501'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_questions_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_questions FOR EACH ROW EXECUTE FUNCTION nursing_handover_questions_guard();
REVOKE ALL ON FUNCTION nursing_handover_questions_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
