-- MEDICURIA V111: a clinic session may be paid before it takes place (owner decision, 23 December 2026: "Make them configurable"). The hospital's switch is
-- the billing setting specialty_sessions_wait_for_payment, OFF as shipped: off, no row is written here and a session is charged when it is recorded, as before.
-- planned_sessions: the patient is here for a session. SpecialtySessionRelay hands it to billing at once, so there is something to pay. The assessment
-- recorded for it takes the same id, and billing keeps a session once by its id: it is never charged twice. A cancelled one is told to billing, which takes
-- the charge back or lists a paid one for a person.
-- The step that waits is WAITING -> STARTED. The database refuses it without the ground, which is stamped on the row and never changes. Recording a finding
-- never waits for money.
-- Rollback: switch the setting off and leave the table: nothing is written to it then. The service before this one keeps working on this schema.
BEGIN;
CREATE TABLE medicuria_specialty.planned_sessions(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,episode_id uuid NOT NULL,
 planned_by uuid NOT NULL,planned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 state varchar(10) NOT NULL DEFAULT 'WAITING' CHECK(state IN('WAITING','STARTED','RECORDED','CANCELLED')),
 -- SETTLED paid or covered; PAYS_LATER admitted or an emergency; BILLING_SILENT billing did not answer; NOT_ASKED the hospital switched it off since; OVERRIDE a person went on, with a reason
 payment_basis varchar(16) CHECK(payment_basis IN('SETTLED','PAYS_LATER','BILLING_SILENT','NOT_ASKED','OVERRIDE')),
 payment_state varchar(40),payment_reason varchar(500) CHECK(char_length(btrim(payment_reason))>=3),
 started_by uuid,started_at timestamptz,ended_by uuid,ended_at timestamptz,end_reason varchar(500) CHECK(char_length(btrim(end_reason))>=3),
 -- what billing was told: the session, and later that it does not take place (said twice, because billing may be pricing it at that moment)
 billed varchar(14) NOT NULL DEFAULT 'PENDING' CHECK(billed IN('PENDING','DELIVERED','DEAD_LETTERED')),
 cancel_told integer NOT NULL DEFAULT 0 CHECK(cancel_told BETWEEN 0 AND 2),
 attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),last_error varchar(64),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,episode_id) REFERENCES medicuria_specialty.episodes(cell_id,facility_id,id),
 CHECK((started_at IS NOT NULL)=(payment_basis IS NOT NULL) AND (started_at IS NOT NULL)=(started_by IS NOT NULL)),
 CHECK(payment_basis IS DISTINCT FROM 'SETTLED' OR payment_state IS NOT NULL),
 CHECK((payment_basis IS NOT DISTINCT FROM 'OVERRIDE')=(payment_reason IS NOT NULL)),
 CHECK((state IN('RECORDED','CANCELLED'))=(ended_at IS NOT NULL) AND (ended_at IS NOT NULL)=(ended_by IS NOT NULL) AND (state='CANCELLED')=(end_reason IS NOT NULL)),
 CHECK((state<>'STARTED' OR started_at IS NOT NULL) AND (state<>'WAITING' OR started_at IS NULL)));
-- One open session of an episode: a second press charges nothing.
CREATE UNIQUE INDEX m17_planned_session_one_open ON medicuria_specialty.planned_sessions(cell_id,facility_id,episode_id) WHERE state IN('WAITING','STARTED');
CREATE INDEX m17_planned_session_episode ON medicuria_specialty.planned_sessions(cell_id,facility_id,episode_id);
CREATE INDEX m17_planned_session_due ON medicuria_specialty.planned_sessions(cell_id,facility_id,next_attempt_at) WHERE billed='PENDING' OR state='CANCELLED' AND cancel_told<2;
CREATE FUNCTION medicuria_specialty.planned_session_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm17_planned_session_kept' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'WAITING' THEN RAISE EXCEPTION 'm17_planned_session_waits' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.episode_id,NEW.planned_by,NEW.planned_at) IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.episode_id,OLD.planned_by,OLD.planned_at)
  OR (NEW.state<>OLD.state AND NOT(OLD.state='WAITING' OR OLD.state='STARTED' AND NEW.state IN('RECORDED','CANCELLED')))
  OR (NEW.state=OLD.state AND ROW(NEW.ended_by,NEW.ended_at,NEW.end_reason) IS DISTINCT FROM ROW(OLD.ended_by,OLD.ended_at,OLD.end_reason))
 THEN RAISE EXCEPTION 'm17_planned_session_frozen' USING ERRCODE='23514';END IF;
 -- The ground is written with the start and never again; the table refuses a start without one.
 IF NOT(OLD.state='WAITING' AND NEW.state='STARTED') AND ROW(NEW.payment_basis,NEW.payment_state,NEW.payment_reason,NEW.started_by,NEW.started_at)
  IS DISTINCT FROM ROW(OLD.payment_basis,OLD.payment_state,OLD.payment_reason,OLD.started_by,OLD.started_at)
 THEN RAISE EXCEPTION 'm17_payment_ground_frozen' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m17_planned_session_guard BEFORE INSERT OR UPDATE OR DELETE ON medicuria_specialty.planned_sessions
 FOR EACH ROW EXECUTE FUNCTION medicuria_specialty.planned_session_guard();
ALTER TABLE medicuria_specialty.planned_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_specialty.planned_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_specialty.planned_sessions FROM PUBLIC;
CREATE POLICY scope ON medicuria_specialty.planned_sessions USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_specialty.planned_sessions TO medicuria_specialty_runtime;
REVOKE ALL ON FUNCTION medicuria_specialty.planned_session_guard() FROM PUBLIC;
-- The M39 cell write fence covers the new table as well (V103).
SELECT medicuria_specialty_fence.m39_attach_cell_write_fence();
COMMIT;
