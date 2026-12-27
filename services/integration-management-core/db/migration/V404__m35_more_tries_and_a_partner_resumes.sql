-- MEDICURIA V404 (M35, additive).
-- 1. The number of tries of one delivery is a setting of the hospital (delivery_max_attempts, 3 unless somebody changes it). The database took no more
--    than 3; it now takes up to 12, the highest value the setting allows. The service decides below that.
-- 2. A suspended partner may be enabled again. The service asks for the enabling right, another person than its author and its verifier, and a valid
--    proof, as at the first time. Everything else in the guard is unchanged from V002.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_integration.delivery_attempts DROP CONSTRAINT delivery_attempts_attempt_no_check,
 ADD CONSTRAINT delivery_attempts_attempt_no_check CHECK(attempt_no BETWEEN 1 AND 12);
ALTER TABLE medicuria_integration.dead_letters DROP CONSTRAINT dead_letters_attempt_count_check,
 ADD CONSTRAINT dead_letters_attempt_count_check CHECK(attempt_count BETWEEN 1 AND 12);
ALTER TABLE medicuria_integration.delivery_schedules DROP CONSTRAINT delivery_schedules_attempts_made_check,
 ADD CONSTRAINT delivery_schedules_attempts_made_check CHECK(attempts_made BETWEEN 0 AND 12);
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
   OR (OLD.status='SUSPENDED' AND NEW.status IN('ENABLED','RETIRED'));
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
