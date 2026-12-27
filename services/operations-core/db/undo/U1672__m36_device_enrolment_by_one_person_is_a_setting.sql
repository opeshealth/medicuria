-- MEDICURIA U1672 (operations-core) - takes V1672 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- It stops when one person did both steps on a row: the earlier rules refuse such a row. Afterwards device models, field matches and activations always need another person again.
-- Lost: the stamps; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1672 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
LOCK TABLE medicuria_operations.m36_device_models,medicuria_operations.m36_mappings,medicuria_operations.m36_devices IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m36_device_models WHERE decided_by=proposed_by) OR EXISTS(SELECT 1 FROM medicuria_operations.m36_mappings WHERE decided_by=proposed_by)
  THEN RAISE EXCEPTION 'one person proposed and decided: keep V1672'; END IF;
END $u$;
DROP TRIGGER a_m36_device_models_person_rule ON medicuria_operations.m36_device_models;
DROP TRIGGER a_m36_mappings_person_rule ON medicuria_operations.m36_mappings;
DROP TRIGGER a_m36_devices_person_rule ON medicuria_operations.m36_devices;
DROP FUNCTION medicuria_operations.m36_person_rule();
ALTER TABLE medicuria_operations.m36_device_models DROP CONSTRAINT m36_model_maker_checker;
ALTER TABLE medicuria_operations.m36_device_models ADD CONSTRAINT m36_model_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by);
ALTER TABLE medicuria_operations.m36_mappings DROP CONSTRAINT m36_mapping_maker_checker;
ALTER TABLE medicuria_operations.m36_mappings ADD CONSTRAINT m36_mapping_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by);
-- The two guards as V140 wrote them.
CREATE OR REPLACE FUNCTION medicuria_operations.m36_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_history_immutable' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'decision'-'decided_by'-'decided_at') IS DISTINCT FROM (to_jsonb(OLD)-'decision'-'decided_by'-'decided_at') THEN
  RAISE EXCEPTION 'm36_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NOT ((OLD.decision='PENDING' AND NEW.decision IN('APPROVED','REJECTED') AND NEW.decided_by IS NOT NULL AND NEW.decided_by<>OLD.proposed_by)
      OR (OLD.decision='APPROVED' AND NEW.decision='RETIRED' AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)
      OR (NEW.decision=OLD.decision AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)) THEN
  RAISE EXCEPTION 'm36_decision_transition_denied' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION medicuria_operations.m36_device_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE model_ok boolean; map_ok boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_device_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT decision='APPROVED' INTO model_ok FROM medicuria_operations.m36_device_models
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND model_id=NEW.model_id;
  IF model_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'm36_model_not_approved' USING ERRCODE='23000'; END IF;
  IF NEW.state<>'ENROLLED' OR NEW.version<>1 THEN RAISE EXCEPTION 'm36_device_must_start_enrolled' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state='RETIRED' THEN RAISE EXCEPTION 'm36_device_retired_terminal' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'state'-'version'-'state_reason'-'last_actor'-'last_seen_at'-'updated_at'-'location_ref'-'firmware_ref'-'gateway_id'-'credential_ref')
    IS DISTINCT FROM (to_jsonb(OLD)-'state'-'version'-'state_reason'-'last_actor'-'last_seen_at'-'updated_at'-'location_ref'-'firmware_ref'-'gateway_id'-'credential_ref') THEN
  RAISE EXCEPTION 'm36_device_identity_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.state<>OLD.state THEN
  IF NOT ((OLD.state='ENROLLED' AND NEW.state IN('MAPPED','RETIRED'))
       OR (OLD.state='MAPPED' AND NEW.state IN('ACTIVE','RETIRED'))
       OR (OLD.state='ACTIVE' AND NEW.state IN('QUARANTINED','RETIRED'))
       OR (OLD.state='QUARANTINED' AND NEW.state IN('ACTIVE','RETIRED'))) THEN
   RAISE EXCEPTION 'm36_device_transition_denied' USING ERRCODE='23000';
  END IF;
  IF NEW.version<=OLD.version THEN RAISE EXCEPTION 'm36_device_version_must_advance' USING ERRCODE='23000'; END IF;
  IF NEW.state IN('MAPPED','ACTIVE') THEN
   SELECT EXISTS(SELECT 1 FROM medicuria_operations.m36_mappings WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id
     AND device_id=NEW.device_id AND decision='APPROVED') INTO map_ok;
   IF NOT map_ok THEN RAISE EXCEPTION 'm36_approved_mapping_required' USING ERRCODE='23000'; END IF;
  END IF;
  IF NEW.state='ACTIVE' THEN
   IF NEW.location_ref IS NULL THEN RAISE EXCEPTION 'm36_location_required' USING ERRCODE='23000'; END IF;
   SELECT decision='APPROVED' INTO model_ok FROM medicuria_operations.m36_device_models
    WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND model_id=NEW.model_id;
   IF model_ok IS DISTINCT FROM true THEN RAISE EXCEPTION 'm36_model_not_approved' USING ERRCODE='23000'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $fn$;
ALTER TABLE medicuria_operations.m36_device_models DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m36_mappings DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m36_devices DROP COLUMN single_person_allowed;
COMMIT;
