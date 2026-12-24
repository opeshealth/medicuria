-- M32: a patient's accepted request to limit (RESTRICTION) or object to (OBJECTION) a use takes effect, and a child's consent names the guardian.
-- 1. Closing a case now says whether the request was accepted. From the moment an accepted one is closed, consents given earlier no longer allow
--    any use other than care by the hospital (purpose CARE) and the patient's own access (PATIENT_ACCESS). Care is never stopped. A consent
--    recorded after it allows that one use again. Cases closed before this migration keep no answer and change nothing.
-- 2. guardian_under_age: below this age a consent is given by a named parent or guardian. 18 unless the hospital chooses another number; 0: not asked.
--    The rule that applied is stamped on the consent, and the database checks it. Nothing here stops a registration or care.
BEGIN;
ALTER TABLE medicuria_privacy.privacy_cases
 ADD COLUMN granted boolean,
 ADD CONSTRAINT m32_case_answer CHECK(granted IS NULL OR status='CLOSED');
CREATE INDEX m32_case_restriction ON medicuria_privacy.privacy_cases(cell_id,facility_id,subject_ref,closed_at DESC)
 WHERE granted AND category IN ('RESTRICTION','OBJECTION');
CREATE FUNCTION medicuria_privacy.case_answer_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status='CLOSED' AND NEW.granted IS DISTINCT FROM OLD.granted THEN
  RAISE EXCEPTION 'privacy_case_transition_denied' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_case_answer_guard BEFORE UPDATE ON medicuria_privacy.privacy_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.case_answer_guard();

-- When the last accepted limit of this patient took effect; null: none.
CREATE FUNCTION medicuria_privacy.use_limited_since(cell uuid,facility uuid,subject uuid) RETURNS timestamptz LANGUAGE sql STABLE AS $f$
 SELECT max(c.closed_at) FROM medicuria_privacy.privacy_cases c
  WHERE c.cell_id=cell AND c.facility_id=facility AND c.subject_ref=subject AND c.granted AND c.category IN ('RESTRICTION','OBJECTION')
$f$;
-- A disclosure is neither asked for nor authorised under a consent that a later limit has ended.
CREATE FUNCTION medicuria_privacy.disclosure_limit_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.purpose NOT IN ('CARE','PATIENT_ACCESS') AND NEW.status IN ('PENDING','AUTHORIZED') AND EXISTS(
   SELECT 1 FROM medicuria_privacy.directives d WHERE d.cell_id=NEW.cell_id AND d.facility_id=NEW.facility_id AND d.id=NEW.directive_id
    AND d.created_at<=medicuria_privacy.use_limited_since(NEW.cell_id,NEW.facility_id,NEW.subject_ref)) THEN
  RAISE EXCEPTION 'privacy_use_limited' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m32_disclosure_limit BEFORE INSERT OR UPDATE ON medicuria_privacy.disclosures
 FOR EACH ROW EXECUTE FUNCTION medicuria_privacy.disclosure_limit_guard();

ALTER TABLE medicuria_privacy.care_consent_settings
 ADD COLUMN guardian_under_age integer NOT NULL DEFAULT 18 CONSTRAINT m32_guardian_under_age CHECK(guardian_under_age BETWEEN 0 AND 25);
ALTER TABLE medicuria_privacy.directives
 ADD COLUMN guardian_needed boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT m32_child_consent CHECK(NOT guardian_needed OR (given_by='RELATIVE' AND giver_name IS NOT NULL AND giver_relationship IS NOT NULL));

REVOKE ALL ON FUNCTION medicuria_privacy.case_answer_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.disclosure_limit_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_privacy.use_limited_since(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_privacy.use_limited_since(uuid,uuid,uuid) TO medicuria_privacy_runtime;
COMMIT;
