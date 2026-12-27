-- MEDICURIA V1541 (M08, M12) - whether the lists of the medicines and of the imaging department need a second person is the hospital's choice.
-- Until now the person who proposed a version could never put it in force (V051, V060, V100), so a hospital with one pharmacist or one radiology manager could not
-- change its prescribing rules, interaction list, screening questions, report forms, critical findings or rooms. One rule for each: medication.lists_second_person and
-- imaging.lists_second_person. Both are ON by default, as before. Off: the person who proposed may also approve, when they hold that right.
-- Unchanged: the connection to the image archive (PACS_CONNECTION) always needs two people, it decides where the images of patients are sent; a version in force never
-- changes; the other governed lists (safety_governed_config, V051) keep two people; the automatic allergy, interaction and dose checks.
-- The database stamps the rule on the approval, always from the hospital's setting and never from what the writer sent; the checks read the stamp.
-- No stored row changes. Grants: none needed. Undo: U1541.
BEGIN;
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1541 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1541 WHERE rule_key NOT IN ('medication.lists_second_person','imaging.lists_second_person')
  UNION ALL VALUES ('medication.lists_second_person', true, 100000), ('imaging.lists_second_person', true, 100001)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1541 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1541 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE medication_governed_config ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medication_governed_config.single_person_allowed IS 'True when the rule medication.lists_second_person was off at the approval (V1541)';
-- Stamps the rule when a draft is put in force. These rows belong to the institution, so the rule is the one of the facility the person works in.
CREATE FUNCTION medication_config_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
DECLARE f uuid := NULLIF(current_setting('app.facility_id', true), '')::uuid;
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' THEN
  NEW.single_person_allowed := f IS NOT NULL AND NOT clinical_workflow_rule_on(NEW.tenant_id, f, 'medication.lists_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION medication_config_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_medication_config_rule_stamp BEFORE INSERT OR UPDATE ON medication_governed_config FOR EACH ROW EXECUTE FUNCTION medication_config_rule_stamp();
-- The V060 check has no name of its own: it is found by what it says. The new one adds the hospital's rule.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'medication_governed_config'::regclass AND contype = 'c'
  AND position('approved_by <> proposed_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE medication_governed_config DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE medication_governed_config ADD CONSTRAINT medication_governed_config_second_person
 CHECK (approved_by IS NULL OR approved_by <> proposed_by OR single_person_allowed);
-- The V051 guard, line for line, with one addition: a medicines row whose stamp allows one person.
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
 IF NEW.status = 'ACTIVE' AND (NEW.approved_by IS NULL OR (NEW.approved_by = NEW.proposed_by
    AND NOT (TG_TABLE_NAME = 'medication_governed_config' AND COALESCE((to_jsonb(NEW)->>'single_person_allowed')::boolean, false))) OR NEW.payload = '{}'::jsonb) THEN
  RAISE EXCEPTION 'activation needs a non-empty payload and a checker other than the maker' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

ALTER TABLE imaging_config_items ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN imaging_config_items.single_person_allowed IS 'True when the rule imaging.lists_second_person was off at the approval (V1541); never for PACS_CONNECTION';
-- Stamps the rule when a draft is put in force; never for the archive connection.
CREATE FUNCTION imaging_config_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 IF TG_OP = 'INSERT' THEN NEW.single_person_allowed := false; RETURN NEW; END IF;
 NEW.single_person_allowed := OLD.single_person_allowed;
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' THEN
  NEW.single_person_allowed := NEW.config_kind <> 'PACS_CONNECTION' AND NOT clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'imaging.lists_second_person');
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION imaging_config_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_imaging_config_rule_stamp BEFORE INSERT OR UPDATE ON imaging_config_items FOR EACH ROW EXECUTE FUNCTION imaging_config_rule_stamp();
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'imaging_config_items'::regclass AND contype = 'c'
  AND position('approved_by <> drafted_by' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE imaging_config_items DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE imaging_config_items ADD CONSTRAINT imaging_config_items_second_person
 CHECK (approved_by IS NULL OR approved_by <> drafted_by OR single_person_allowed);
-- The V100 guard, line for line, with one addition: a row whose stamp allows one person.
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
 IF OLD.status = 'DRAFT' AND NEW.status = 'ACTIVE' AND NEW.approved_by = OLD.drafted_by AND NOT NEW.single_person_allowed THEN
  RAISE EXCEPTION 'maker-checker: the approver must differ from the drafter' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
COMMIT;
