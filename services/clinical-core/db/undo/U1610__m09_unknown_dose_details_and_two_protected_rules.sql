-- MEDICURIA U1610 - takes V1610 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about one of the rules, when one person did both steps, or when a dose carries a reason: that would be lost.
-- The migrator's list (medicuria_migrator.applied) still names V1610 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout = '10s';
LOCK TABLE clinical_workflow_rules, clinical_workflow_rule_off_requests, medication_dose_records, medication_admin_policy, medication_dose_correction_countersigns IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key IN ('medication.policy_second_person', 'medication.correction_second_person'))
    OR EXISTS (SELECT 1 FROM clinical_workflow_rule_off_requests WHERE rule_key IN ('medication.policy_second_person', 'medication.correction_second_person'))
    OR EXISTS (SELECT 1 FROM medication_dose_records WHERE details_reason IS NOT NULL)
    OR EXISTS (SELECT 1 FROM medication_admin_policy WHERE approved_by = proposed_by)
    OR EXISTS (SELECT 1 FROM medication_dose_correction_countersigns WHERE countersigned_by = corrected_by) THEN
  RAISE EXCEPTION 'one person did both steps, a dose carries a reason, or the hospital decided about a rule of V1610: keep V1610';
 END IF;
END $u$;
CREATE OR REPLACE FUNCTION medication_dose_correction_countersigns_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE k record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'correction countersignatures are add-only' USING ERRCODE = '23514'; END IF;
 SELECT dose_id, patient_id, actor_id, witness_id INTO k FROM medication_dose_corrections
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND correction_id = NEW.correction_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown correction' USING ERRCODE = '23503'; END IF;
 IF k.witness_id IS NOT NULL THEN RAISE EXCEPTION 'a witnessed correction needs no countersignature' USING ERRCODE = '23514'; END IF;
 IF k.dose_id <> NEW.dose_id OR k.patient_id <> NEW.patient_id OR k.actor_id <> NEW.corrected_by THEN
  RAISE EXCEPTION 'countersignature does not match its correction' USING ERRCODE = '23514';
 END IF;
 IF NEW.countersigned_by = k.actor_id THEN RAISE EXCEPTION 'nobody countersigns their own correction' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $g$;
ALTER TABLE medication_dose_correction_countersigns DROP CONSTRAINT medication_dose_correction_countersigns_second_person;
ALTER TABLE medication_dose_correction_countersigns DROP COLUMN single_person_allowed;
ALTER TABLE medication_dose_correction_countersigns ADD CHECK (countersigned_by <> corrected_by);
CREATE OR REPLACE FUNCTION medication_admin_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'administration policy is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'administration policy starts as DRAFT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.policy_version,NEW.proposed_by,NEW.proposed_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.policy_version,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'policy identity and proposer are immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'RETIRED' THEN RAISE EXCEPTION 'a retired policy is final' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'ACTIVE' THEN
  IF NEW.status <> 'RETIRED' OR ROW(NEW.payload,NEW.evidence_ref,NEW.authorization_ref,NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.payload,OLD.evidence_ref,OLD.authorization_ref,OLD.approved_by,OLD.approved_at) THEN
   RAISE EXCEPTION 'an active policy is immutable; retire it and propose a new version' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.status = 'RETIRED' THEN RAISE EXCEPTION 'retire only an active policy' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' AND (NEW.approved_by IS NULL OR NEW.approved_by = NEW.proposed_by OR NEW.payload = '{}'::jsonb) THEN
  RAISE EXCEPTION 'activation needs a non-empty payload and a checker other than the maker' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
ALTER TABLE medication_admin_policy DROP CONSTRAINT medication_admin_policy_second_person;
ALTER TABLE medication_admin_policy DROP COLUMN single_person_allowed;
ALTER TABLE medication_admin_policy ADD CHECK (approved_by IS NULL OR approved_by <> proposed_by);
DROP FUNCTION medication_admin_policy_loosens(jsonb, jsonb);
ALTER TABLE medication_dose_records DROP COLUMN details_reason;
-- The catalogue as it stands now, without the two rules.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('medication.policy_second_person', 'medication.correction_second_person');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
