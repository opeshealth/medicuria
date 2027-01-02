-- MEDICURIA U405 (integration-management-core) - takes V405 back. Run by a person, never by the migrator, and only after the earlier service runs again.
-- It stops when one person did both steps on a row: the earlier checks refuse such a row. Lost: the stamps and who asked to switch a rule off.
-- The migrator's list (medicuria_migrator.applied) still names V405 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
SET LOCAL row_security=off;
LOCK TABLE medicuria_integration.partners,medicuria_integration.api_products,medicuria_integration.mapping_versions,medicuria_integration.messages,medicuria_integration.replay_requests,medicuria_integration.event_types,medicuria_integration.dead_letters IN ACCESS EXCLUSIVE MODE;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_integration.partners WHERE verified_by=created_by OR enabled_by IN (created_by,verified_by))
  OR EXISTS(SELECT 1 FROM medicuria_integration.api_products WHERE published_by=created_by)
  OR EXISTS(SELECT 1 FROM medicuria_integration.mapping_versions WHERE validated_by=created_by OR approved_by IN (created_by,validated_by))
  OR EXISTS(SELECT 1 FROM medicuria_integration.messages WHERE reviewed_by=received_by)
  OR EXISTS(SELECT 1 FROM medicuria_integration.replay_requests WHERE reviewed_by=requested_by)
  OR EXISTS(SELECT 1 FROM medicuria_integration.event_types WHERE created_by IN (activated_by,retired_by))
  OR EXISTS(SELECT 1 FROM medicuria_integration.dead_letters WHERE resolved_by=created_by) THEN RAISE EXCEPTION 'one person did both steps: keep V405'; END IF;
END $u$;
DROP TRIGGER facility_settings_off_needs_two ON medicuria_integration.facility_settings;
DROP FUNCTION medicuria_integration.switching_off_needs_two();
DROP TABLE medicuria_integration.second_person_off_requests;
DROP FUNCTION medicuria_integration.keep_off_request();
ALTER TABLE medicuria_integration.partners DROP CONSTRAINT m35_partner_enabled_by_third;
DROP TRIGGER a_m35_partners_verified_stamp ON medicuria_integration.partners;
ALTER TABLE medicuria_integration.partners DROP CONSTRAINT m35_partner_verified_by_other,ADD CHECK(verified_by IS NULL OR verified_by<>created_by),DROP COLUMN verified_alone_allowed;
DROP TRIGGER a_m35_partners_enabled_stamp ON medicuria_integration.partners;
ALTER TABLE medicuria_integration.partners DROP CONSTRAINT m35_partner_enabled_by_other,ADD CHECK(enabled_by IS NULL OR enabled_by<>created_by),DROP COLUMN enabled_alone_allowed;
DROP TRIGGER a_m35_api_products_published_stamp ON medicuria_integration.api_products;
ALTER TABLE medicuria_integration.api_products DROP CONSTRAINT m35_api_published_by_other,ADD CHECK(published_by IS NULL OR published_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_m35_mapping_versions_validated_stamp ON medicuria_integration.mapping_versions;
ALTER TABLE medicuria_integration.mapping_versions DROP CONSTRAINT m35_mapping_validated_by_other,ADD CHECK(validated_by IS NULL OR validated_by<>created_by),DROP COLUMN validated_alone_allowed;
DROP TRIGGER a_m35_mapping_versions_approved_stamp ON medicuria_integration.mapping_versions;
ALTER TABLE medicuria_integration.mapping_versions DROP CONSTRAINT m35_mapping_approved_by_other,ADD CHECK(approved_by IS NULL OR (approved_by<>created_by AND approved_by<>validated_by)),DROP COLUMN approved_alone_allowed;
DROP TRIGGER a_m35_messages_accepted_stamp ON medicuria_integration.messages;
ALTER TABLE medicuria_integration.messages DROP CONSTRAINT m35_message_reviewed_by_other,ADD CHECK(reviewed_by IS NULL OR reviewed_by<>received_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_m35_replay_requests_approved_pending_delivery_stamp ON medicuria_integration.replay_requests;
ALTER TABLE medicuria_integration.replay_requests DROP CONSTRAINT m35_replay_reviewed_by_other,ADD CHECK(reviewed_by IS NULL OR reviewed_by<>requested_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_m35_event_types_active_stamp ON medicuria_integration.event_types;
ALTER TABLE medicuria_integration.event_types DROP CONSTRAINT m35_event_type_activated_by_other,ADD CHECK(activated_by IS NULL OR activated_by<>created_by),DROP COLUMN single_person_allowed;
DROP TRIGGER a_m35_event_types_retired_stamp ON medicuria_integration.event_types;
ALTER TABLE medicuria_integration.event_types DROP CONSTRAINT m35_event_type_retired_by_other,DROP COLUMN retired_alone_allowed;
DROP TRIGGER a_m35_dead_letters_resolved_stamp ON medicuria_integration.dead_letters;
ALTER TABLE medicuria_integration.dead_letters DROP CONSTRAINT m35_dead_letter_resolved_by_other,ADD CHECK(resolved_by IS NULL OR resolved_by<>created_by),DROP COLUMN single_person_allowed;
DROP FUNCTION medicuria_integration.second_person_stamp();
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
CREATE OR REPLACE FUNCTION medicuria_integration.registry_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE m record;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm35_record_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'DRAFT' OR NEW.version<>1 THEN
   RAISE EXCEPTION 'm35_forged_initial_state' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm35_version_mismatch' USING ERRCODE='23514';END IF;
 IF NOT((OLD.status='DRAFT' AND NEW.status='ACTIVE') OR (OLD.status='ACTIVE' AND NEW.status='RETIRED'))
  OR (to_jsonb(NEW)-ARRAY['status','version','activated_by','retired_by'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','activated_by','retired_by'])
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 IF NEW.status='ACTIVE' AND NEW.mapping_version_id IS NOT NULL THEN
  SELECT status INTO m FROM medicuria_integration.mapping_versions
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.mapping_version_id;
  IF NOT FOUND OR m.status<>'APPROVED' THEN
   RAISE EXCEPTION 'm35_mapping_not_approved' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE OR REPLACE FUNCTION medicuria_integration.dead_letter_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm35_record_delete_denied' USING ERRCODE='23514';END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'OPEN' OR NEW.version<>1 THEN
   RAISE EXCEPTION 'm35_forged_initial_state' USING ERRCODE='23514';END IF;
  IF (SELECT count(*) FROM medicuria_integration.delivery_attempts WHERE cell_id=NEW.cell_id
    AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id AND outcome<>'DELIVERED')<>NEW.attempt_count
   OR EXISTS(SELECT 1 FROM medicuria_integration.delivery_attempts WHERE cell_id=NEW.cell_id
    AND facility_id=NEW.facility_id AND replay_id=NEW.replay_id AND outcome='DELIVERED')
  THEN RAISE EXCEPTION 'm35_dead_letter_unsupported' USING ERRCODE='23514';END IF;
  RETURN NEW;
 END IF;
 IF NEW.version<>OLD.version+1 OR OLD.status<>'OPEN' OR NEW.status<>'RESOLVED'
  OR (to_jsonb(NEW)-ARRAY['status','version','resolution','resolved_by','resolved_at'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','resolution','resolved_by','resolved_at'])
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
COMMIT;
