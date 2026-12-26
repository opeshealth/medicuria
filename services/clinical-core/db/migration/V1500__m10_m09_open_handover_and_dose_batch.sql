-- MEDICURIA V1500 - M10, M09: an open handover never blocks a patient, and batch and expiry on a dose are the hospital's choice.
-- 1. A patient has at most one open handover (V083), and only its sender could take it back. When the sender and the receiver had both gone home, the
--    patient could not be handed over by anybody. The rule nursing.handover_withdrawn_by_colleague, ON by default, lets another person who may hand
--    patients over withdraw it, with a reason. The row keeps who decided, when and why; the outbox event is written in the same transaction. Unchanged:
--    only the named receiver accepts or refuses, never the sender; a decided handover is final; the content never changes; a person whom HR has stopped
--    is refused.
-- 2. The rule medication.dose_batch_and_expiry, ON by default as the form asked until now: the nurse writes the batch number and expiry of a dose.
--    It decides what the form asks. A batch or expiry that was written is kept as before.
-- The database stamps the first rule on the withdrawal and checks the row against it. No existing row is changed: a handover withdrawn before this file
-- was withdrawn by its sender. Grants: none needed (the stamp is written by the database alone). Undo: U1500.
BEGIN;
-- The catalogue is read as it stands and written again with the two rules added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1500 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1500
   WHERE rule_key NOT IN ('nursing.handover_withdrawn_by_colleague', 'medication.dose_batch_and_expiry')
  UNION ALL VALUES ('nursing.handover_withdrawn_by_colleague', true, 100000), ('medication.dose_batch_and_expiry', true, 100001)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1500 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1500 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE nursing_handovers ADD COLUMN colleague_withdrawal_allowed boolean;
COMMENT ON COLUMN nursing_handovers.colleague_withdrawal_allowed IS 'Rule nursing.handover_withdrawn_by_colleague when somebody other than the sender withdrew the handover; NULL otherwise (V1500)';
-- Stamps the rule at the decision. Runs before the guard of V1175, which refuses any second decision.
CREATE FUNCTION nursing_handover_withdrawal_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.colleague_withdrawal_allowed := CASE WHEN NEW.status = 'WITHDRAWN' AND NEW.decided_by IS DISTINCT FROM NEW.sender_id
  THEN clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'nursing.handover_withdrawn_by_colleague') END;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION nursing_handover_withdrawal_stamp() FROM PUBLIC;
CREATE TRIGGER a_handover_withdrawal_stamp BEFORE INSERT OR UPDATE ON nursing_handovers FOR EACH ROW EXECUTE FUNCTION nursing_handover_withdrawal_stamp();

-- The V083 check "withdrawn by the sender" has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'nursing_handovers'::regclass AND contype = 'c'
  AND position('WITHDRAWN' IN pg_get_constraintdef(oid)) > 0 AND position('decided_by = sender_id' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE nursing_handovers DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE nursing_handovers ADD CONSTRAINT nursing_handovers_withdrawn_by CHECK (status <> 'WITHDRAWN'
 OR (decided_by IS NOT NULL AND decision_reason_code IS NOT NULL AND (decided_by = sender_id OR colleague_withdrawal_allowed IS TRUE)));
COMMIT;
