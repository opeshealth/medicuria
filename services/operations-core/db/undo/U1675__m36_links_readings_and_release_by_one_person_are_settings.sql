-- MEDICURIA U1675 (operations-core) - takes V1675 back. Run by a person, never by the migrator, before U1672, and only after the earlier operations-core runs again.
-- It stops when one person did both steps on a link or a reading: the earlier rules refuse such a row. Afterwards both always need another person again;
-- the release of a held device is then asked by the service only, as before. Lost: the stamps of links and readings; the audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1675 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.m36_associations,medicuria_operations.m36_readings IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.m36_associations WHERE verified_by=created_by) OR EXISTS(SELECT 1 FROM medicuria_operations.m36_readings WHERE reviewed_by=ingested_by)
  THEN RAISE EXCEPTION 'one person did both steps: keep V1675'; END IF;
END $u$;
DROP TRIGGER a_m36_associations_person_rule ON medicuria_operations.m36_associations;
DROP TRIGGER a_m36_readings_person_rule ON medicuria_operations.m36_readings;
ALTER TABLE medicuria_operations.m36_associations DROP CONSTRAINT m36_assoc_verifier_independent;
ALTER TABLE medicuria_operations.m36_associations ADD CONSTRAINT m36_assoc_verifier_independent CHECK(verified_by IS NULL OR verified_by<>created_by),DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.m36_readings DROP CONSTRAINT m36_reading_reviewer_independent;
ALTER TABLE medicuria_operations.m36_readings ADD CONSTRAINT m36_reading_reviewer_independent CHECK(reviewed_by IS NULL OR reviewed_by<>ingested_by),DROP COLUMN single_person_allowed;
-- The function as V1672 wrote it, and the two guards as V140 wrote them.
CREATE OR REPLACE FUNCTION medicuria_operations.m36_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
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
 IF (to_jsonb(NEW)-'state'-'ends_at'-'verified_by'-'verified_at'-'ended_by') IS DISTINCT FROM (to_jsonb(OLD)-'state'-'ends_at'-'verified_by'-'verified_at'-'ended_by') THEN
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
 IF (to_jsonb(NEW)-'status'-'association_id'-'reviewed_by'-'reviewed_at'-'review_note_code') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'association_id'-'reviewed_by'-'reviewed_at'-'review_note_code') THEN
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
COMMIT;
