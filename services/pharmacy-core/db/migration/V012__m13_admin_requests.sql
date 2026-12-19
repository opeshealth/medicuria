-- M13 "Ask the administrator" (drawn page Users & Roles, 5-pharmacy.html): a pharmacy staff member asks the hospital administrator
-- for an access or role change for a named colleague. The pharmacy never changes accounts or roles itself; the request is recorded
-- here and handed to the administrator through the outbox (event m13.admin_request.requested) in the same transaction.
-- Requests are never deleted; the asker, the colleague and the text are immutable.
BEGIN;
CREATE TABLE medicuria_pharmacy.admin_requests(
 request_id uuid NOT NULL,
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 staff_ref uuid NOT NULL,
 change_asked varchar(1000) NOT NULL CHECK(length(btrim(change_asked)) >= 5),
 status varchar(10) NOT NULL DEFAULT 'SENT' CHECK(status IN ('SENT','CLOSED')),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 row_version integer NOT NULL DEFAULT 1,
 PRIMARY KEY(cell_id,facility_id,request_id)
);
CREATE FUNCTION medicuria_pharmacy.guard_admin_request() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'admin requests are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.request_id,NEW.cell_id,NEW.facility_id,NEW.staff_ref,NEW.change_asked,NEW.requested_by,NEW.requested_at)
    IS DISTINCT FROM (OLD.request_id,OLD.cell_id,OLD.facility_id,OLD.staff_ref,OLD.change_asked,OLD.requested_by,OLD.requested_at) THEN
  RAISE EXCEPTION 'admin request identity is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER admin_requests_guard BEFORE UPDATE OR DELETE ON medicuria_pharmacy.admin_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_admin_request();
CREATE INDEX admin_requests_recent ON medicuria_pharmacy.admin_requests(cell_id,facility_id,requested_at DESC);
COMMIT;
