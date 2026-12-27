-- MEDICURIA V1675 (M36, additive): three more steps with a medical device need a second person only where the hospital wants it. Kept in M29, each ships 1, as before:
--  * device_patient_link_needs_second_person: the link between a device and a patient is confirmed by another person than the one who made it (V140).
--  * device_reading_needs_second_person: a held reading is released or refused by another person than the one who sent it (V140).
--  * device_release_needs_second_person: a device held for review goes back to work by another person than the last one who acted. Until now only the
--    service asked this; the database asks it now too.
--  * Never a choice: a reading is released only with a confirmed link that covers its time, only for the reasons a person can resolve, and never changed;
--    the signing keys of the gateways and the clock rules keep their second person.
--  * The rule in force is stamped on the row at the decision, always from the setting. These rules protect patients: switching one off takes a reason and a
--    second person (V1666), and a step done by one person writes its own line in the audit.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V140, V1326 and V1672. Undo: U1675.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.m36_associations ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m36_associations.single_person_allowed IS 'M29 device_patient_link_needs_second_person was 0 when this was decided';
ALTER TABLE medicuria_operations.m36_readings ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m36_readings.single_person_allowed IS 'M29 device_reading_needs_second_person was 0 when this was decided';
-- The function of V1672, which now knows the rule of each step.
CREATE OR REPLACE FUNCTION medicuria_operations.m36_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE o jsonb; n jsonb:=to_jsonb(NEW); rule text;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 o:=to_jsonb(OLD);
 NEW.single_person_allowed:=OLD.single_person_allowed;
 rule:=CASE
  WHEN TG_TABLE_NAME='m36_devices' AND o->>'state'='MAPPED' AND n->>'state'='ACTIVE' THEN 'device_enrolment_needs_second_person'
  WHEN TG_TABLE_NAME='m36_devices' AND o->>'state'='QUARANTINED' AND n->>'state'='ACTIVE' THEN 'device_release_needs_second_person'
  WHEN TG_TABLE_NAME='m36_associations' AND o->>'state'='PENDING_VERIFICATION' AND n->>'state'<>'PENDING_VERIFICATION' THEN 'device_patient_link_needs_second_person'
  WHEN TG_TABLE_NAME='m36_readings' AND o->>'status'='QUARANTINED' AND n->>'status'<>'QUARANTINED' THEN 'device_reading_needs_second_person'
  WHEN o->>'decision'='PENDING' AND n->>'decision'<>'PENDING' THEN 'device_enrolment_needs_second_person' END;
 IF rule IS NOT NULL THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29',rule,1)=0;
  -- A device row names only its author and the last person who acted, so the rule is checked here: activation against the author, release against the last one.
  IF TG_TABLE_NAME='m36_devices' AND NOT NEW.single_person_allowed
    AND n->>'last_actor'=(CASE WHEN o->>'state'='MAPPED' THEN o->>'created_by' ELSE o->>'last_actor' END) THEN
   RAISE EXCEPTION 'm36_activation_needs_another_person' USING ERRCODE='23000'; END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER a_m36_associations_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m36_associations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_person_rule();
CREATE TRIGGER a_m36_readings_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m36_readings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m36_person_rule();
-- The two guards of V140 with the stamp.
CREATE OR REPLACE FUNCTION medicuria_operations.m36_association_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE dev_state text; overlap boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_association_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  SELECT state INTO dev_state FROM medicuria_operations.m36_devices
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND device_id=NEW.device_id;
  IF dev_state IS DISTINCT FROM 'ACTIVE' THEN RAISE EXCEPTION 'm36_device_not_active' USING ERRCODE='23000'; END IF;
  IF NEW.state<>'PENDING_VERIFICATION' THEN RAISE EXCEPTION 'm36_association_must_start_pending' USING ERRCODE='23000'; END IF;
  SELECT EXISTS(SELECT 1 FROM medicuria_operations.m36_associations a WHERE a.device_id=NEW.device_id AND a.state IN('ACTIVE','ENDED')
    AND (a.ends_at IS NULL OR a.ends_at>NEW.starts_at)) INTO overlap;
  IF overlap THEN RAISE EXCEPTION 'm36_association_overlap' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-'state'-'ends_at'-'verified_by'-'verified_at'-'ended_by'-'single_person_allowed') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'ends_at'-'verified_by'-'verified_at'-'ended_by'-'single_person_allowed') THEN
  RAISE EXCEPTION 'm36_association_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.state<>OLD.state AND NOT ((OLD.state='PENDING_VERIFICATION' AND NEW.state IN('ACTIVE','REJECTED'))
                               OR (OLD.state='ACTIVE' AND NEW.state='ENDED')) THEN
  RAISE EXCEPTION 'm36_association_transition_denied' USING ERRCODE='23000';
 END IF;
 IF NEW.state=OLD.state AND to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN
  RAISE EXCEPTION 'm36_association_content_immutable' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;
CREATE OR REPLACE FUNCTION medicuria_operations.m36_reading_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE ok boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm36_reading_history_immutable' USING ERRCODE='23000'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status NOT IN('ACCEPTED','QUARANTINED') THEN RAISE EXCEPTION 'm36_reading_must_start_accepted_or_quarantined' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF (to_jsonb(NEW)-'status'-'association_id'-'reviewed_by'-'reviewed_at'-'review_note_code'-'single_person_allowed') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'association_id'-'reviewed_by'-'reviewed_at'-'review_note_code'-'single_person_allowed') THEN
  RAISE EXCEPTION 'm36_reading_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.status=OLD.status THEN
  IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN RAISE EXCEPTION 'm36_reading_content_immutable' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status<>'QUARANTINED' OR NEW.status NOT IN('RELEASED','REJECTED') THEN
  RAISE EXCEPTION 'm36_reading_transition_denied' USING ERRCODE='23000';
 END IF;
 IF NEW.status='RELEASED' THEN
  -- Only reasons a human can resolve with evidence may be released; unit, mapping and inactive-device faults can only be rejected.
  IF OLD.quarantine_reason NOT IN('NO_ASSOCIATION','CLOCK_POLICY_MISSING','CLOCK_SKEW_EXCEEDED') THEN
   RAISE EXCEPTION 'm36_reading_reason_not_releasable' USING ERRCODE='23000';
  END IF;
  SELECT EXISTS(SELECT 1 FROM medicuria_operations.m36_associations a
   WHERE a.cell_id=NEW.cell_id AND a.facility_id=NEW.facility_id AND a.association_id=NEW.association_id
     AND a.device_id=NEW.device_id AND a.state IN('ACTIVE','ENDED') AND a.verified_by IS NOT NULL
     AND a.starts_at<=NEW.device_time AND (a.ends_at IS NULL OR a.ends_at>=NEW.device_time)) INTO ok;
  IF NOT ok THEN RAISE EXCEPTION 'm36_verified_association_covering_time_required' USING ERRCODE='23000'; END IF;
  IF NEW.observation_code IS NULL THEN RAISE EXCEPTION 'm36_mapping_required' USING ERRCODE='23000'; END IF;
 END IF;
 RETURN NEW;
END $fn$;
ALTER TABLE medicuria_operations.m36_associations DROP CONSTRAINT m36_assoc_verifier_independent;
ALTER TABLE medicuria_operations.m36_associations ADD CONSTRAINT m36_assoc_verifier_independent CHECK(verified_by IS NULL OR verified_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_operations.m36_readings DROP CONSTRAINT m36_reading_reviewer_independent;
ALTER TABLE medicuria_operations.m36_readings ADD CONSTRAINT m36_reading_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>ingested_by OR single_person_allowed);
COMMIT;
