-- MEDICURIA U1571 (portal-core) - takes V1571 back: the V114 guard returns. Dates already moved stay; later moves no longer arrive. Run by a person, never by the migrator.
-- The migrator's list (medicuria_migrator.applied) still names V1571 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_portal.appointment_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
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
COMMIT;
