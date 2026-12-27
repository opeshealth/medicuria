-- MEDICURIA U404 (integration-management-core) - takes V404 back. Run by a person, never by the migrator, and only after the earlier service runs again.
-- It stops when a delivery was tried more than 3 times: the earlier limit refuses such a row.
-- The migrator's list (medicuria_migrator.applied) still names V404 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_integration.delivery_attempts,medicuria_integration.dead_letters,medicuria_integration.delivery_schedules,medicuria_integration.partners IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_integration.delivery_attempts WHERE attempt_no>3) OR EXISTS(SELECT 1 FROM medicuria_integration.dead_letters WHERE attempt_count>3)
  OR EXISTS(SELECT 1 FROM medicuria_integration.delivery_schedules WHERE attempts_made>3)
 THEN RAISE EXCEPTION 'a delivery was tried more than 3 times: keep V404'; END IF;
END $u$;
ALTER TABLE medicuria_integration.delivery_attempts DROP CONSTRAINT delivery_attempts_attempt_no_check,
 ADD CONSTRAINT delivery_attempts_attempt_no_check CHECK(attempt_no BETWEEN 1 AND 3);
ALTER TABLE medicuria_integration.dead_letters DROP CONSTRAINT dead_letters_attempt_count_check,
 ADD CONSTRAINT dead_letters_attempt_count_check CHECK(attempt_count BETWEEN 1 AND 3);
ALTER TABLE medicuria_integration.delivery_schedules DROP CONSTRAINT delivery_schedules_attempts_made_check,
 ADD CONSTRAINT delivery_schedules_attempts_made_check CHECK(attempts_made BETWEEN 0 AND 3);
CREATE OR REPLACE FUNCTION medicuria_integration.state_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE allowed_columns text[]; allowed_state boolean; stage text;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm35_record_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  stage=CASE TG_TABLE_NAME
   WHEN 'partners' THEN 'PENDING' WHEN 'api_products' THEN 'DRAFT'
   WHEN 'developer_apps' THEN 'REQUESTED' WHEN 'mapping_versions' THEN 'DRAFT'
   WHEN 'messages' THEN 'QUARANTINED' WHEN 'replay_requests' THEN 'REQUESTED'
   END;
  IF NEW.status<>stage OR NEW.version<>1 THEN
   RAISE EXCEPTION 'm35_forged_initial_state' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm35_version_mismatch' USING ERRCODE='23514';END IF;
 CASE TG_TABLE_NAME
 WHEN 'partners' THEN
  allowed_columns=ARRAY['status','version','updated_at','verified_by','enabled_by','suspended_by','retired_by','proof_id'];
  allowed_state=(OLD.status='PENDING' AND NEW.status='VERIFIED')
   OR (OLD.status='VERIFIED' AND NEW.status='ENABLED')
   OR (OLD.status='ENABLED' AND NEW.status='SUSPENDED')
   OR (OLD.status='SUSPENDED' AND NEW.status='RETIRED');
  IF OLD.proof_id IS NOT NULL AND NEW.proof_id IS DISTINCT FROM OLD.proof_id
   THEN RAISE EXCEPTION 'm35_partner_proof_rebinding' USING ERRCODE='23514';END IF;
 WHEN 'api_products' THEN
  allowed_columns=ARRAY['status','version','updated_at','published_by'];
  allowed_state=OLD.status='DRAFT' AND NEW.status='PUBLISHED';
 WHEN 'developer_apps' THEN
  allowed_columns=ARRAY['status','version','reviewed_by','reviewed_at'];
  allowed_state=(OLD.status='REQUESTED' AND NEW.status='APPROVED')
   OR (OLD.status='APPROVED' AND NEW.status='SUSPENDED');
 WHEN 'mapping_versions' THEN
  allowed_columns=ARRAY['status','version','validated_by','approved_by'];
  allowed_state=(OLD.status='DRAFT' AND NEW.status='VALIDATED')
   OR (OLD.status='VALIDATED' AND NEW.status='APPROVED');
 WHEN 'messages' THEN
  allowed_columns=ARRAY['status','version','reviewed_by'];
  allowed_state=OLD.status='QUARANTINED' AND NEW.status='ACCEPTED';
 WHEN 'replay_requests' THEN
  allowed_columns=ARRAY['status','version','reviewed_by','reviewed_at'];
  allowed_state=OLD.status='REQUESTED' AND NEW.status IN('APPROVED_PENDING_DELIVERY','DENIED');
 ELSE RAISE EXCEPTION 'm35_unknown_control_table' USING ERRCODE='23514';
 END CASE;
 IF NOT COALESCE(allowed_state,false) OR
  (to_jsonb(NEW)-allowed_columns) IS DISTINCT FROM (to_jsonb(OLD)-allowed_columns)
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
