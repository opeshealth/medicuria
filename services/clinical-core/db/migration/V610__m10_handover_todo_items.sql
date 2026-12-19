-- MEDICURIA V610 - M10 handover to-do items (doctor and nurse handover, drawings "To do this shift").
-- GATED BUILD (Issue #71). Additive, authority-free (R610 holds grants/policies).
-- A to-do item belongs to one handover (V083 nursing_handovers). The sender or the receiver of that handover may add an item; only the
-- DESIGNATED receiver may tick it done, once. Content is immutable, nothing is deleted; the tick is the only change ever allowed.
-- The database enforces the same rules as NursingHandoverExtrasJdbc so nobody can bypass them.
CREATE TABLE nursing_handover_todo_items (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 todo_id uuid NOT NULL,
 command_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 body text NOT NULL CHECK (body = btrim(body) AND length(body) BETWEEN 1 AND 500 AND body !~ '[[:cntrl:]]'),
 added_by uuid NOT NULL,
 added_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 done boolean NOT NULL DEFAULT false,
 done_command_id uuid,
 done_by uuid,
 done_at timestamptz,
 done_authorization_ref text CHECK (done_authorization_ref IS NULL OR length(btrim(done_authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, todo_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, done_command_id),
 FOREIGN KEY (tenant_id, facility_id, handover_id) REFERENCES nursing_handovers(tenant_id, facility_id, handover_id),
 CHECK ((NOT done) = (done_by IS NULL AND done_at IS NULL AND done_command_id IS NULL AND done_authorization_ref IS NULL))
);
CREATE INDEX nursing_handover_todo_items_ho_idx ON nursing_handover_todo_items(tenant_id, facility_id, handover_id, added_at);
ALTER TABLE nursing_handover_todo_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_todo_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_todo_items FROM PUBLIC;

CREATE FUNCTION nursing_handover_todo_items_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE ho record;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handover to-do items are never deleted' USING ERRCODE = '23514'; END IF;
 SELECT sender_id, receiver_id, status INTO ho FROM nursing_handovers
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND handover_id = NEW.handover_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'handover not found' USING ERRCODE = '23503'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.done THEN RAISE EXCEPTION 'a to-do item starts not done' USING ERRCODE = '23514'; END IF;
  IF NEW.added_by <> ho.sender_id AND NEW.added_by <> ho.receiver_id THEN
   RAISE EXCEPTION 'only the sender or the receiver of the handover may add a to-do item' USING ERRCODE = '42501';
  END IF;
  IF ho.status IN ('REJECTED','WITHDRAWN') THEN RAISE EXCEPTION 'the handover is closed' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.done OR NOT NEW.done OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.todo_id,NEW.command_id,NEW.handover_id,NEW.body,NEW.added_by,NEW.added_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.todo_id,OLD.command_id,OLD.handover_id,OLD.body,OLD.added_by,OLD.added_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'to-do content is immutable; only the single tick may be recorded' USING ERRCODE = '23514';
 END IF;
 IF NEW.done_by <> ho.receiver_id THEN
  RAISE EXCEPTION 'only the designated receiver ticks a to-do item' USING ERRCODE = '42501';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER nursing_handover_todo_items_guard BEFORE INSERT OR UPDATE OR DELETE ON nursing_handover_todo_items FOR EACH ROW EXECUTE FUNCTION nursing_handover_todo_items_guard();
REVOKE ALL ON FUNCTION nursing_handover_todo_items_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
