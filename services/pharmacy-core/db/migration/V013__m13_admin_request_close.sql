-- M13 admin requests, administrator side: an administrator (pharmacy.config.review) closes a request with a note saying what was
-- done. Nobody closes their own request (database check too). Closing is final; only status and the closing fields change.
BEGIN;
ALTER TABLE medicuria_pharmacy.admin_requests
 ADD COLUMN closed_by uuid,
 ADD COLUMN closed_at timestamptz,
 ADD COLUMN close_note varchar(1000),
 ADD CONSTRAINT admin_requests_close_shape CHECK((status='CLOSED')=(closed_by IS NOT NULL AND closed_at IS NOT NULL AND close_note IS NOT NULL)),
 ADD CONSTRAINT admin_requests_not_self CHECK(closed_by IS NULL OR closed_by<>requested_by);
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_admin_request() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'admin requests are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.request_id,NEW.cell_id,NEW.facility_id,NEW.staff_ref,NEW.change_asked,NEW.requested_by,NEW.requested_at)
    IS DISTINCT FROM (OLD.request_id,OLD.cell_id,OLD.facility_id,OLD.staff_ref,OLD.change_asked,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'admin request identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'CLOSED' THEN RAISE EXCEPTION 'a closed admin request is final' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
