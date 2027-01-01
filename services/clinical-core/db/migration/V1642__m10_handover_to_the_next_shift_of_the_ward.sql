-- MEDICURIA V1642 (M10, additive): a nurse hands over to the next shift of the ward (launch test, 28 December 2026).
-- Until now a handover named one receiving person; at shift change the nurse does not know who comes. From now on a handover names EITHER one
-- person (receiver_id, as before) OR a ward (receiver_ward_id): one of the nurses whose shift runs on that ward accepts it, and it is hers.
--  * Accepting is the decision the table already has: status ACKNOWLEDGED, decided_by (who took it), decided_at (when). Nothing new is written for it.
--  * Nobody accepts their own handover: checked here for both kinds (nursing_handovers_accepted_by_another); V1240 checked it through receiver_id.
--  * A handover given to a ward is accepted or withdrawn, never refused: there is no single person who could send it back.
--  * nursing_handover_settings.ward_unaccepted_minutes: minutes after it was given when a handover to a ward that nobody accepted is told to the head
--    nurse. Default 60, 5 to 1440. The database stamps the time on the row (accept_due_at) from the setting in force; the service cannot choose it.
--  * nursing_handover_late_flags: one row when the head nurse was told, so nobody is told twice. Insert only.
-- The earlier service keeps working on this schema: it writes and reads handovers to a person and does not list those given to a ward (a colleague
-- can still withdraw one, V1500). It writes new versions of the settings without the new column, which then take the default again.
-- Apply R1642 straight after this file: it holds the rights on the new table, the new function and the new outbox event. Undo: db/undo/U1642.
BEGIN;
SET LOCAL lock_timeout = '10s';

-- 1. The setting ------------------------------------------------------------------------------------------------------------------------
ALTER TABLE nursing_handover_settings ADD COLUMN ward_unaccepted_minutes integer NOT NULL DEFAULT 60
 CONSTRAINT nursing_handover_settings_ward_unaccepted_minutes CHECK (ward_unaccepted_minutes BETWEEN 5 AND 1440);
COMMENT ON COLUMN nursing_handover_settings.ward_unaccepted_minutes IS 'Minutes after which a handover given to a ward and accepted by nobody is told to the head nurse (V1642)';

-- The minutes in force for a hospital: the newest version of its settings, or the default of the column when it has none yet.
CREATE FUNCTION nursing_ward_handover_minutes(p_tenant uuid, p_facility uuid) RETURNS integer LANGUAGE sql STABLE AS $m$
 SELECT COALESCE((SELECT w.ward_unaccepted_minutes FROM public.nursing_handover_settings w
                  WHERE w.tenant_id = p_tenant AND w.facility_id = p_facility ORDER BY w.version DESC LIMIT 1), 60)
$m$;
REVOKE ALL ON FUNCTION nursing_ward_handover_minutes(uuid, uuid) FROM PUBLIC;

-- 2. What one person sent at one time (V1175): to a person or to a ward --------------------------------------------------------------------
ALTER TABLE nursing_handover_sends ALTER COLUMN receiver_id DROP NOT NULL, ADD COLUMN receiver_ward_id uuid,
 ADD CONSTRAINT nursing_handover_sends_one_receiver CHECK (num_nonnulls(receiver_id, receiver_ward_id) = 1);

-- 3. The handover of one patient -------------------------------------------------------------------------------------------------------------
ALTER TABLE nursing_handovers ALTER COLUMN receiver_id DROP NOT NULL, ADD COLUMN receiver_ward_id uuid, ADD COLUMN accept_due_at timestamptz,
 ADD CONSTRAINT nursing_handovers_one_receiver CHECK (num_nonnulls(receiver_id, receiver_ward_id) = 1),
 ADD CONSTRAINT nursing_handovers_accepted_by_another CHECK (status <> 'ACKNOWLEDGED' OR decided_by <> sender_id),
 ADD CONSTRAINT nursing_handovers_ward_never_refused CHECK (status <> 'REJECTED' OR receiver_id IS NOT NULL),
 ADD CONSTRAINT nursing_handovers_accept_due CHECK ((receiver_ward_id IS NULL) = (accept_due_at IS NULL)),
 -- V1175's link to the send carries receiver_id, and an empty receiver_id switches that link off: this one holds for both kinds.
 ADD CONSTRAINT nursing_handovers_send_any_receiver_fk FOREIGN KEY (tenant_id, facility_id, send_id)
  REFERENCES nursing_handover_sends(tenant_id, facility_id, send_id);
COMMENT ON COLUMN nursing_handovers.receiver_ward_id IS 'The ward whose next shift receives the handover; empty when one person is named (V1642)';
COMMENT ON COLUMN nursing_handovers.accept_due_at IS 'When a handover to a ward that nobody accepted is told to the head nurse; stamped by the database from the setting (V1642)';
CREATE INDEX nursing_handovers_ward_waiting_idx ON nursing_handovers(tenant_id, facility_id, receiver_ward_id, submitted_at)
 WHERE status = 'SUBMITTED' AND receiver_ward_id IS NOT NULL;

-- The time is the database's: whatever the caller sent is replaced.
CREATE FUNCTION nursing_handover_accept_due_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF NEW.receiver_ward_id IS NULL THEN
  NEW.accept_due_at := NULL;
 ELSE
  NEW.accept_due_at := NEW.submitted_at + make_interval(mins => public.nursing_ward_handover_minutes(NEW.tenant_id, NEW.facility_id));
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION nursing_handover_accept_due_stamp() FROM PUBLIC;
CREATE TRIGGER a_handover_accept_due_stamp BEFORE INSERT ON nursing_handovers FOR EACH ROW EXECUTE FUNCTION nursing_handover_accept_due_stamp();

-- The V1175 guard, replaced to cover receiver_ward_id and accept_due_at. Same decisions, same refusals.
CREATE OR REPLACE FUNCTION nursing_handovers_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'handovers are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided handover is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.handover_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.sender_id,NEW.receiver_id,NEW.sender_shift_id,NEW.situation,NEW.background,NEW.assessment,NEW.recommendation,NEW.outstanding_task_ids,NEW.authorization_ref,NEW.submitted_at,NEW.due_dose_ids,NEW.ward_batch_id,NEW.ward_id,NEW.stability,NEW.todos,NEW.waiting_for,NEW.send_id,NEW.receiver_ward_id,NEW.accept_due_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.handover_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.sender_id,OLD.receiver_id,OLD.sender_shift_id,OLD.situation,OLD.background,OLD.assessment,OLD.recommendation,OLD.outstanding_task_ids,OLD.authorization_ref,OLD.submitted_at,OLD.due_dose_ids,OLD.ward_batch_id,OLD.ward_id,OLD.stability,OLD.todos,OLD.waiting_for,OLD.send_id,OLD.receiver_ward_id,OLD.accept_due_at) THEN
  RAISE EXCEPTION 'handover content is immutable; only the single decision may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

-- 4. The head nurse was told ------------------------------------------------------------------------------------------------------------------
CREATE TABLE nursing_handover_late_flags (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 flagged_at timestamptz NOT NULL,
 told jsonb NOT NULL CHECK (jsonb_typeof(told) = 'array' AND jsonb_array_length(told) BETWEEN 1 AND 40),
 authorization_ref text NOT NULL CHECK (length(btrim(authorization_ref)) BETWEEN 3 AND 128),
 PRIMARY KEY (tenant_id, facility_id, handover_id),
 FOREIGN KEY (tenant_id, facility_id, handover_id) REFERENCES nursing_handovers(tenant_id, facility_id, handover_id)
);
ALTER TABLE nursing_handover_late_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_handover_late_flags FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_handover_late_flags FROM PUBLIC;
CREATE FUNCTION nursing_handover_late_flags_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'a late-handover flag is never changed or deleted' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION nursing_handover_late_flags_guard() FROM PUBLIC;
CREATE TRIGGER nursing_handover_late_flags_guard BEFORE UPDATE OR DELETE ON nursing_handover_late_flags FOR EACH ROW EXECUTE FUNCTION nursing_handover_late_flags_guard();

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1175.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
