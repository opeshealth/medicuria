-- MEDICURIA U1500 - takes V1500 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about one of the two rules, or when a colleague withdrew a handover: the earlier check refuses such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1500 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE clinical_workflow_rules, nursing_handovers IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key IN ('nursing.handover_withdrawn_by_colleague', 'medication.dose_batch_and_expiry'))
    OR EXISTS (SELECT 1 FROM nursing_handovers WHERE status = 'WITHDRAWN' AND decided_by <> sender_id) THEN
  RAISE EXCEPTION 'a colleague withdrew a handover, or the hospital decided about the rules of V1500: keep V1500';
 END IF;
END $u$;
DROP TRIGGER a_handover_withdrawal_stamp ON nursing_handovers;
DROP FUNCTION nursing_handover_withdrawal_stamp();
ALTER TABLE nursing_handovers DROP CONSTRAINT nursing_handovers_withdrawn_by;
ALTER TABLE nursing_handovers DROP COLUMN colleague_withdrawal_allowed;
ALTER TABLE nursing_handovers ADD CHECK (status <> 'WITHDRAWN' OR (decided_by = sender_id AND decision_reason_code IS NOT NULL));
-- The catalogue as it stands now, without the two rules.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('nursing.handover_withdrawn_by_colleague', 'medication.dose_batch_and_expiry');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
