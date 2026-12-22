-- MEDICURIA V1230 - M08: the automatic re-check after a dose or an allergy is named as such, and a release ticket survives a re-check that cleared its order.
-- 1. medication_safety_assessments.triggered_by_command: the command of the person after whose action the service assessed the order by itself. recorded_by stays
--    that person; the column (and the operation medication.reassess.automatic) says that they did not ask for it. NULL: a person asked.
-- 2. medication_release_decisions.cleared_revision: the patient's safety data moved on after the ticket was issued, and the order was assessed again and cleared at
--    this revision. safety_revision stays the ticket's, which the pharmacy compares. The database checks it: the runtime cannot claim a clearance that is not there.
-- No new grant: the INSERT grants of R061 and R063 are table-wide. Existing rows keep NULL.
-- Rollback: drop the trigger, the function and the two columns; an older service does not write them.
BEGIN;
ALTER TABLE medication_safety_assessments ADD COLUMN triggered_by_command uuid;
ALTER TABLE medication_safety_assessments ADD CONSTRAINT medication_assessment_triggered_kind CHECK (triggered_by_command IS NULL OR kind = 'REASSESS');

ALTER TABLE medication_release_decisions ADD COLUMN cleared_revision bigint;
ALTER TABLE medication_release_decisions ADD CONSTRAINT medication_release_cleared_later
 CHECK (cleared_revision IS NULL OR (decision = 'AUTHORIZED_FOR_HANDOVER' AND cleared_revision > safety_revision));

CREATE FUNCTION medication_release_cleared_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM medication_release_tickets k
    JOIN medication_orders o ON o.tenant_id = k.tenant_id AND o.order_id = k.order_id
    JOIN patient_safety_state s ON s.tenant_id = k.tenant_id AND s.patient_id = k.patient_id
    WHERE k.tenant_id = NEW.tenant_id AND k.ticket_id = NEW.ticket_id AND k.safety_revision = NEW.safety_revision
      AND o.status = 'AUTHORIZED' AND o.current_version = k.order_version
      AND s.safety_revision = NEW.cleared_revision AND o.assessed_post_revision >= NEW.cleared_revision) THEN
  RAISE EXCEPTION 'the order was not cleared at the present safety revision' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_release_cleared_guard BEFORE INSERT ON medication_release_decisions
 FOR EACH ROW WHEN (NEW.cleared_revision IS NOT NULL) EXECUTE FUNCTION medication_release_cleared_guard();
COMMIT;
