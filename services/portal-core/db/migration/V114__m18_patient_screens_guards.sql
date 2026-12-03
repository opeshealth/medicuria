BEGIN;
CREATE FUNCTION medicuria_portal.appointment_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_appointment_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.requested_by,NEW.service_code,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.requested_by,OLD.service_code,OLD.created_at)
  OR NEW.version<>OLD.version+1
  OR NOT ((OLD.status='REQUESTED' AND NEW.status IN ('CONFIRMED','DECLINED','CANCELLED'))
   OR (OLD.status='CONFIRMED' AND NEW.status IN ('CANCELLED','CHECKED_IN')))
  OR (OLD.decided_by IS NOT NULL AND NEW.decided_by IS DISTINCT FROM OLD.decided_by) THEN
  RAISE EXCEPTION 'portal_appointment_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_appointment_guard BEFORE UPDATE OR DELETE ON medicuria_portal.appointment_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.appointment_guard();

CREATE FUNCTION medicuria_portal.thread_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_thread_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.opened_by,NEW.team_code,NEW.subject_line,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.opened_by,OLD.team_code,OLD.subject_line,OLD.created_at)
  OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'portal_thread_rebinding_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_thread_guard BEFORE UPDATE OR DELETE ON medicuria_portal.message_threads
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.thread_guard();

-- messages are append-only except the read receipt, which may be set once.
CREATE FUNCTION medicuria_portal.message_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_message_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.thread_id,NEW.sender_kind,NEW.sender_id,NEW.body,NEW.attachment_refs,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.thread_id,OLD.sender_kind,OLD.sender_id,OLD.body,OLD.attachment_refs,OLD.created_at)
  OR OLD.read_at IS NOT NULL THEN
  RAISE EXCEPTION 'portal_message_immutable' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_message_guard BEFORE UPDATE OR DELETE ON medicuria_portal.messages
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.message_guard();

CREATE FUNCTION medicuria_portal.preference_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_preference_no_delete' USING ERRCODE='23514';END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.subject_ref,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.subject_ref,OLD.created_at)
  OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'portal_preference_rebinding_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_preference_guard BEFORE UPDATE OR DELETE ON medicuria_portal.patient_preferences
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.preference_guard();
COMMIT;
