-- MEDICURIA V1543 (M01) - whether the identity of a patient is verified by somebody other than the person who registered them is the hospital's choice.
-- Until now the service alone asked for another person. The rule registration.identity_second_person is ON by default, as before. Off: the person who registered the
-- patient may also verify the identity, when they hold that right and give the evidence. The identity event says that one person did both.
-- From now on the database checks it too: it reads who registered the patient and the hospital's setting, never what the writer sent.
-- Unchanged: a verification always names its evidence. A proof of identity for another service names a second person only when there was one.
-- No stored row changes. Grants: none needed (the runtime role already reads patient_registration_audit in its scope, R001). Undo: U1543.
BEGIN;
-- The catalogue is read as it stands and written again with the rule added, so a rule of another file is never lost, whatever the order.
CREATE TEMPORARY TABLE rules_before_v1543 ON COMMIT DROP AS SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue();
DO $add$
DECLARE body text;
BEGIN
 SELECT string_agg(format('(%L, %s)', rule_key, CASE WHEN default_on THEN 'true' ELSE 'false' END), E',\n  ' ORDER BY n) INTO STRICT body FROM (
  SELECT rule_key, default_on, row_number() OVER () AS n FROM rules_before_v1543 WHERE rule_key NOT IN ('registration.identity_second_person')
  UNION ALL VALUES ('registration.identity_second_person', true, 100000)) x;
 EXECUTE 'CREATE OR REPLACE FUNCTION clinical_workflow_rule_catalogue() RETURNS TABLE(rule_key text, default_on boolean) LANGUAGE sql IMMUTABLE AS '
  || quote_literal(E'\n VALUES\n  ' || body || E'\n');
END
$add$;
REVOKE ALL ON FUNCTION clinical_workflow_rule_catalogue() FROM PUBLIC;
DO $same$
BEGIN
 IF EXISTS (SELECT rule_key, default_on FROM rules_before_v1543 EXCEPT SELECT rule_key, default_on FROM clinical_workflow_rule_catalogue()) THEN
  RAISE EXCEPTION 'V1543 would drop or change a workflow rule';
 END IF;
END
$same$;

ALTER TABLE patient_identity_events ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN patient_identity_events.single_person_allowed IS 'True when the person who registered the patient also verified the identity, under the rule registration.identity_second_person switched off (V1543)';
-- Refuses a verification by the registrar while the rule is on, and marks it when the hospital allows one person.
CREATE FUNCTION patient_identity_event_rule_stamp() RETURNS trigger LANGUAGE plpgsql AS $stamp$
BEGIN
 NEW.single_person_allowed := false;
 IF NEW.event_kind = 'IDENTITY_VERIFIED' AND EXISTS (SELECT 1 FROM patient_registration_audit r
   WHERE r.tenant_id = NEW.tenant_id AND r.patient_id = NEW.patient_id AND r.actor_id = NEW.actor_id) THEN
  IF clinical_workflow_rule_on(NEW.tenant_id, NEW.facility_id, 'registration.identity_second_person') THEN
   RAISE EXCEPTION 'the identity is verified by another person than the one who registered the patient' USING ERRCODE = '23514';
  END IF;
  NEW.single_person_allowed := true;
 END IF;
 RETURN NEW;
END $stamp$;
REVOKE ALL ON FUNCTION patient_identity_event_rule_stamp() FROM PUBLIC;
CREATE TRIGGER a_patient_identity_event_rule_stamp BEFORE INSERT ON patient_identity_events FOR EACH ROW EXECUTE FUNCTION patient_identity_event_rule_stamp();
COMMIT;
