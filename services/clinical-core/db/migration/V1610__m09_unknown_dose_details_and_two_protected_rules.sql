-- MEDICURIA V1610 (M09) - a dose is never impossible to record, and the last two second-person checks of giving medicines are settings (owner, 27 December 2026).
-- 1. details_reason: why the batch, the expiry or the place is not known (label torn, brought by the family). The nurse ticks "Not known" and says why; the dose is kept with the
--    mark of V1572. The service refuses only a form that asked for the details and got neither them nor a reason. A page opened before the update is accepted and marked.
-- 2. medication.policy_second_person       the rules for giving medicines (V070) are put in force by another person than their author
--    medication.correction_second_person   a corrected dose is countersigned by another person than the one who corrected it (V1060)
--    Both are ON by default, as before, and both protect patients: switching one off takes a reason and a second administrator (V1590).
-- Never by one person, whatever the setting: rules with fewer witnesses or fewer identity checks than before (or the very first rules), the witness of a controlled medicine, and
-- the countersignature of a dose that needed a witness, was not given or came from a downtime paper.
-- The database stamps the rule in force on the row, never what a writer sent. No stored row changes. Undo: U1610. Apply R1610 straight after this file
BEGIN;
SET LOCAL lock_timeout = '10s';
-- The catalogue is read as it stands and written again with the rules added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1610 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1610 WHERE rule_key NOT IN ('medication.policy_second_person', 'medication.correction_second_person')
  UNION ALL VALUES ('medication.policy_second_person', true, 100000), ('medication.correction_second_person', true, 100001)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1610 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1610 would drop or change a workflow rule';
 END IF;
END
$same$;


ALTER TABLE medication_dose_records ADD COLUMN details_reason text CONSTRAINT medication_dose_records_details_reason
 CHECK (details_reason IS NULL OR length(btrim(details_reason)) BETWEEN 3 AND 200);
COMMENT ON COLUMN medication_dose_records.details_reason IS 'Why the batch, expiry or place was not known, in the words of the nurse (V1610)';

ALTER TABLE medication_admin_policy ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
-- The default only fills the rows already there. The table keeps no default (V070): the guard below sets the value on every new row.
ALTER TABLE medication_admin_policy ALTER COLUMN single_person_allowed DROP DEFAULT;
COMMENT ON COLUMN medication_admin_policy.single_person_allowed IS 'True when the rule medication.policy_second_person was off at the approval (V1610)';
-- Whether new rules ask for fewer witnesses or fewer identity checks than the rules before them. No rules before: yes, so the first ones take two people.
CREATE FUNCTION medication_admin_policy_loosens(p_old jsonb, p_new jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $l$
 -- A missing key counts as nothing asked for in the new rules, and as asked for in the old ones; an answer that stays unknown is "yes": two people.
 SELECT COALESCE(p_old IS NULL OR p_new IS NULL
  OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(p_old->'witnessRequiredFlags', '[]'::jsonb)) x WHERE NOT COALESCE(p_new->'witnessRequiredFlags', '[]'::jsonb) ? x)
  OR (COALESCE((p_old->>'correctionWitnessRequired')::boolean, true) AND NOT COALESCE((p_new->>'correctionWitnessRequired')::boolean, false))
  -- A way to identify the patient that needs no second person must have been one before.
  OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(COALESCE(p_new->'identityMethods', '[]'::jsonb)) x WHERE NOT COALESCE(p_new->'manualIdentityMethods', '[]'::jsonb) ? x
   AND NOT (COALESCE(p_old->'identityMethods', '[]'::jsonb) ? x AND NOT COALESCE(p_old->'manualIdentityMethods', '[]'::jsonb) ? x)), true)
$l$;
REVOKE ALL ON FUNCTION medication_admin_policy_loosens(jsonb, jsonb) FROM PUBLIC;
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'medication_admin_policy'::regclass AND contype = 'c'
  AND position('approved_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE medication_admin_policy DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE medication_admin_policy ADD CONSTRAINT medication_admin_policy_second_person
 CHECK (approved_by IS NULL OR approved_by <> proposed_by OR single_person_allowed);
-- The V070 guard with the hospital's rule added.
CREATE OR REPLACE FUNCTION medication_admin_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE f uuid := NULLIF(current_setting('app.facility_id', true), '')::uuid; earlier jsonb;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'administration policy is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  NEW.single_person_allowed := false;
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
 IF NEW.status = 'ACTIVE' AND (NEW.approved_by IS NULL OR NEW.payload = '{}'::jsonb) THEN
  RAISE EXCEPTION 'activation needs a non-empty payload and a checker' USING ERRCODE = '23514';
 END IF;
 -- The rows belong to the institution, so the rule is the one of the facility the person works in; without it, two people.
 NEW.single_person_allowed := f IS NOT NULL AND NOT clinical_workflow_rule_on(NEW.tenant_id, f, 'medication.policy_second_person');
 IF NEW.approved_by = NEW.proposed_by THEN
  IF NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'activation needs a checker other than the maker' USING ERRCODE = '23514'; END IF;
  SELECT p.payload INTO earlier FROM medication_admin_policy p WHERE p.tenant_id = NEW.tenant_id AND p.policy_version <> NEW.policy_version AND p.approved_at IS NOT NULL ORDER BY p.approved_at DESC, p.policy_version DESC LIMIT 1;
  IF medication_admin_policy_loosens(earlier, NEW.payload) THEN RAISE EXCEPTION 'fewer witnesses or identity checks need a second person' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END
$guard$;

ALTER TABLE medication_dose_correction_countersigns ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medication_dose_correction_countersigns.single_person_allowed IS 'True when one person was enough for this countersignature (V1610)';
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'medication_dose_correction_countersigns'::regclass AND contype = 'c'
  AND position('countersigned_by <> corrected_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE medication_dose_correction_countersigns DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE medication_dose_correction_countersigns ADD CONSTRAINT medication_dose_correction_countersigns_second_person
 CHECK (countersigned_by <> corrected_by OR single_person_allowed);
-- The V1060 guard with the hospital's rule added.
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
 -- Alone only where the hospital chose so, and never for a dose that needed a witness (a controlled medicine always does) or was not given: those keep two people.
 NEW.single_person_allowed := NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'medication.correction_second_person')
  AND EXISTS (SELECT 1 FROM medication_dose_records d WHERE d.tenant_id = NEW.tenant_id AND d.facility_id = NEW.facility_id AND d.dose_id = NEW.dose_id AND d.outcome = 'ADMINISTERED' AND d.entry_mode <> 'DOWNTIME' AND d.witness_id IS NULL);
 IF NEW.countersigned_by = k.actor_id AND NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'nobody countersigns their own correction' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $g$;

COMMIT;
