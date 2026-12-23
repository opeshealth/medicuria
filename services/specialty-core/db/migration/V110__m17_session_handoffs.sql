-- MEDICURIA V110: each specialty session recorded for a patient is handed to billing once, so it reaches the cashier. The row is written in the
-- transaction of the assessment and names its outbox event; a correction of an assessment is not another session. SpecialtySessionRelay delivers it.
-- Append-only except the delivery state; FORCE RLS per cell and facility. Only sessions recorded from now on are handed over.
BEGIN;
CREATE TABLE medicuria_specialty.session_handoffs(
 event_id uuid PRIMARY KEY REFERENCES medicuria_specialty.outbox(id),
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,assessment_id uuid NOT NULL,
 state varchar(14) NOT NULL DEFAULT 'PENDING' CHECK(state IN('PENDING','DELIVERED','DEAD_LETTERED')),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 lease_id uuid,lease_until timestamptz,last_error varchar(64),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),delivered_at timestamptz,
 UNIQUE(cell_id,facility_id,assessment_id),
 CHECK((state='DELIVERED')=(delivered_at IS NOT NULL)),
 FOREIGN KEY(cell_id,facility_id,assessment_id) REFERENCES medicuria_specialty.assessments(cell_id,facility_id,id));
CREATE INDEX m17_session_handoffs_due ON medicuria_specialty.session_handoffs(cell_id,facility_id,state,next_attempt_at);
CREATE FUNCTION medicuria_specialty.session_handoff_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' OR OLD.state<>'PENDING'
  OR ROW(NEW.event_id,NEW.cell_id,NEW.facility_id,NEW.assessment_id,NEW.created_at)
   IS DISTINCT FROM ROW(OLD.event_id,OLD.cell_id,OLD.facility_id,OLD.assessment_id,OLD.created_at)
 THEN RAISE EXCEPTION 'm17_session_handoff_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_session_handoff_guard BEFORE UPDATE OR DELETE ON medicuria_specialty.session_handoffs
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.session_handoff_guard();
ALTER TABLE medicuria_specialty.session_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.session_handoffs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_specialty.session_handoffs FROM PUBLIC;
CREATE POLICY scope ON medicuria_specialty.session_handoffs USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_specialty.session_handoffs TO medicuria_specialty_runtime;
REVOKE ALL ON FUNCTION medicuria_specialty.session_handoff_guard() FROM PUBLIC;
-- The M39 cell write fence covers the new table as well (V103).
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
COMMIT;
