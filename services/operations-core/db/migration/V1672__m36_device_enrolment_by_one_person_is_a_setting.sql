-- MEDICURIA V1672 (M36, additive): whether putting a device in service needs a second person is the hospital's choice.
--  * Until now the person who proposed a device model or a field match could never approve it, and the person who enrolled a device could never
--    activate it (V140; the last one was asked by the service only, and is now asked by the database too).
--    Setting M29 device_enrolment_needs_second_person (ships 1, as before). 0: the same person may, when they hold the right.
--  * Not touched here: the link between a device and a patient, a held reading and the release of a device held for review (V1675). Always another
--    person, whatever is set: the signing keys of the gateways and the clock rules.
--  * The rule in force is stamped on the row when it is decided, always from the setting and never from what the writer sent; guards and checks read it.
--  * It protects patients, so changing this setting needs a reason and a second person (FacilitySettings.TWO_PERSON_KEYS; V1703 lets M29 wait for one).
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V140 and V1326. Undo: U1672.
BEGIN;
ALTER TABLE medicuria_operations.m36_device_models ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m36_device_models.single_person_allowed IS 'M29 device_enrolment_needs_second_person was 0 when this was decided';
ALTER TABLE medicuria_operations.m36_mappings ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m36_mappings.single_person_allowed IS 'M29 device_enrolment_needs_second_person was 0 when this was decided';
ALTER TABLE medicuria_operations.m36_devices ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m36_devices.single_person_allowed IS 'M29 device_enrolment_needs_second_person was 0 when this was decided';

-- Runs before the guards (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m36_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE decided boolean;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF TG_TABLE_NAME='m36_devices' THEN decided:=to_jsonb(OLD)->>'state'='MAPPED' AND to_jsonb(NEW)->>'state'='ACTIVE';
 ELSE decided:=to_jsonb(OLD)->>'decision'='PENDING' AND to_jsonb(NEW)->>'decision'<>'PENDING'; END IF;
 IF decided THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','device_enrolment_needs_second_person',1)=0;
  IF TG_TABLE_NAME='m36_devices' AND to_jsonb(NEW)->>'last_actor'=to_jsonb(OLD)->>'created_by' AND NOT NEW.single_person_allowed THEN
   RAISE EXCEPTION 'm36_activation_needs_another_person' USING ERRCODE='23000'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m36_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m36_device_models_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m36_device_models
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_person_rule();
CREATE TRIGGER a_m36_mappings_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m36_mappings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_person_rule();
CREATE TRIGGER a_m36_devices_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m36_devices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_person_rule();

-- The guard of V140 with the stamp; the clock rules and the gateway keys have no stamp and stay as they are.
CREATE OR REPLACE FUNCTION medicuria_operations.m36_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_history_immutable' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'decision'-'decided_by'-'decided_at'-'single_person_allowed') IS DISTINCT FROM (to_jsonb(OLD)-'decision'-'decided_by'-'decided_at'-'single_person_allowed') THEN
  RAISE EXCEPTION 'm36_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NOT ((OLD.decision='PENDING' AND NEW.decision IN('APPROVED','REJECTED') AND NEW.decided_by IS NOT NULL AND (NEW.decided_by<>OLD.proposed_by OR COALESCE((to_jsonb(NEW)->>'single_person_allowed')::boolean,false)))
      OR (OLD.decision='APPROVED' AND NEW.decision='RETIRED' AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)
      OR (NEW.decision=OLD.decision AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)) THEN
  RAISE EXCEPTION 'm36_decision_transition_denied' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;
-- The guard of V140 with the stamp.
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
 IF (to_jsonb(NEW)-'state'-'version'-'state_reason'-'last_actor'-'last_seen_at'-'updated_at'-'location_ref'-'firmware_ref'-'gateway_id'-'credential_ref'-'single_person_allowed')
    IS DISTINCT FROM (to_jsonb(OLD)-'state'-'version'-'state_reason'-'last_actor'-'last_seen_at'-'updated_at'-'location_ref'-'firmware_ref'-'gateway_id'-'credential_ref'-'single_person_allowed') THEN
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

ALTER TABLE medicuria_operations.m36_device_models DROP CONSTRAINT m36_model_maker_checker;
ALTER TABLE medicuria_operations.m36_device_models ADD CONSTRAINT m36_model_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
ALTER TABLE medicuria_operations.m36_mappings DROP CONSTRAINT m36_mapping_maker_checker;
ALTER TABLE medicuria_operations.m36_mappings ADD CONSTRAINT m36_mapping_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
COMMIT;
