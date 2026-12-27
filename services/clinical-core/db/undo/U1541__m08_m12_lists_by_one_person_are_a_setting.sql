-- MEDICURIA U1541 - takes V1541 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again.
-- It stops when the hospital decided about one of the two rules, or when one person proposed and approved a list: the earlier checks refuse such a row.
-- The migrator's list (medicuria_migrator.applied) still names V1541 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE clinical_workflow_rules, medication_governed_config, imaging_config_items IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_workflow_rules WHERE rule_key IN ('medication.lists_second_person','imaging.lists_second_person'))
    OR EXISTS (SELECT 1 FROM medication_governed_config WHERE approved_by = proposed_by) OR EXISTS (SELECT 1 FROM imaging_config_items WHERE approved_by = drafted_by) THEN
  RAISE EXCEPTION 'the hospital uses the choice of V1541: keep V1541';
 END IF;
END $u$;
DROP TRIGGER a_medication_config_rule_stamp ON medication_governed_config;
DROP FUNCTION medication_config_rule_stamp();
DROP TRIGGER a_imaging_config_rule_stamp ON imaging_config_items;
DROP FUNCTION imaging_config_rule_stamp();
-- The guards of V051 and V100 as they were.
CREATE OR REPLACE FUNCTION safety_governed_config_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'governed configuration is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'governed configuration starts as DRAFT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.config_kind,NEW.config_version,NEW.proposed_by,NEW.proposed_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.config_kind,OLD.config_version,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'configuration identity and proposer are immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'RETIRED' THEN RAISE EXCEPTION 'a retired configuration is final' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'ACTIVE' THEN
  IF NEW.status <> 'RETIRED' OR ROW(NEW.payload,NEW.evidence_ref,NEW.authorization_ref,NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.payload,OLD.evidence_ref,OLD.authorization_ref,OLD.approved_by,OLD.approved_at) THEN
   RAISE EXCEPTION 'an active configuration is immutable; retire it and propose a new version' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 -- OLD is DRAFT
 IF NEW.status = 'RETIRED' THEN RAISE EXCEPTION 'retire only an active configuration' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' AND (NEW.approved_by IS NULL OR NEW.approved_by = NEW.proposed_by OR NEW.payload = '{}'::jsonb) THEN
  RAISE EXCEPTION 'activation needs a non-empty payload and a checker other than the maker' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE OR REPLACE FUNCTION imaging_config_items_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'imaging configuration is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'configuration enters as DRAFT' USING ERRCODE = '23514'; END IF;
  NEW.content_digest := sha256(convert_to(NEW.content::text, 'UTF8'));
  RETURN NEW;
 END IF;
 IF OLD.status = 'RETIRED' THEN RAISE EXCEPTION 'a retired configuration version is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.config_id,NEW.command_id,NEW.config_kind,NEW.config_key,NEW.version,NEW.content,NEW.content_digest,NEW.drafted_by,NEW.drafted_at,NEW.draft_authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.config_id,OLD.command_id,OLD.config_kind,OLD.config_key,OLD.version,OLD.content,OLD.content_digest,OLD.drafted_by,OLD.drafted_at,OLD.draft_authorization_ref) THEN
  RAISE EXCEPTION 'configuration content is immutable; draft a new version' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'ACTIVE' AND (NEW.status <> 'RETIRED' OR ROW(NEW.approved_by,NEW.approved_at,NEW.approve_authorization_ref) IS DISTINCT FROM ROW(OLD.approved_by,OLD.approved_at,OLD.approve_authorization_ref)) THEN
  RAISE EXCEPTION 'an active configuration can only be retired' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' AND NEW.approved_by = OLD.drafted_by THEN
  RAISE EXCEPTION 'maker-checker: the approver must differ from the drafter' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
ALTER TABLE medication_governed_config DROP CONSTRAINT medication_governed_config_second_person;
ALTER TABLE medication_governed_config DROP COLUMN single_person_allowed;
ALTER TABLE medication_governed_config ADD CHECK (approved_by IS NULL OR approved_by <> proposed_by);
ALTER TABLE imaging_config_items DROP CONSTRAINT imaging_config_items_second_person;
ALTER TABLE imaging_config_items DROP COLUMN single_person_allowed;
ALTER TABLE imaging_config_items ADD CHECK (approved_by IS NULL OR approved_by <> drafted_by);
-- The catalogue as it stands now, without the rule.
DO $drop$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM clinical_workflow_rule_catalogue()) x
  WHERE rule_key NOT IN ('medication.lists_second_person','imaging.lists_second_person');
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$drop$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
COMMIT;
