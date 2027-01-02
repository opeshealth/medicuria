-- MEDICURIA V405 (M35, additive): each second-person rule of connections to other systems is a setting (owner order, 2 January 2027).
-- All seven ship 1: another person, as before.
--   partner_needs_second_person          a partner is verified by another person than its author, and enabled by a third
--   api_publish_needs_second_person      an interface is published by another person than its author
--   mapping_needs_second_person          a translation is validated by another person than its author, and approved by a third
--   message_review_needs_second_person   a message held aside is accepted by another person than the one who received it
--   replay_review_needs_second_person    sending a message again is decided by another person than the one who asked
--   event_type_needs_second_person       a kind of message is put in use, or taken out of use, by another person than its author
--   dead_letter_needs_second_person      an undelivered message is settled by another person than the one who recorded it
-- Not a choice: the access of an application to an interface, and the reference of its key (V403), keep their second person: nobody gives access alone.
-- The proofs of the partner and of each message are still asked for. The rule in force is stamped on the row at the decision, always from the setting
-- and never from what the writer sent; the checks read the stamp. Switching a rule off takes two people.
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. Needs V404. Undo: U405.
BEGIN;
SET LOCAL lock_timeout='10s';
-- Arguments: the setting, the column of the stamp, the states that are the decision.
CREATE FUNCTION medicuria_integration.second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE stamp boolean:=false;
BEGIN
 IF TG_OP='UPDATE' THEN
  stamp:=(to_jsonb(OLD)->>TG_ARGV[1])::boolean;
  IF NEW.status<>OLD.status AND NEW.status=ANY(string_to_array(TG_ARGV[2],',')) THEN
   stamp:=EXISTS(SELECT 1 FROM medicuria_integration.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id AND f.setting_key=TG_ARGV[0] AND f.value='0'::jsonb);
  END IF;
 END IF;
 RETURN jsonb_populate_record(NEW,jsonb_build_object(TG_ARGV[1],stamp));
END $f$;
REVOKE ALL ON FUNCTION medicuria_integration.second_person_stamp() FROM PUBLIC;
-- The checks of V001 and V005 have no name of their own: they are found by what they say. This helper ends with the session.
CREATE FUNCTION pg_temp.m35_drop_check(tbl regclass,decides text,asks text) RETURNS void LANGUAGE plpgsql AS $f$
DECLARE one text;
BEGIN
 SELECT conname INTO STRICT one FROM pg_constraint WHERE conrelid=tbl AND contype='c' AND pg_get_constraintdef(oid) ~ ('\m'||decides||' <> '||asks||'\M');
 EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I',tbl,one);
END $f$;
-- The names of the triggers run before the guards of the tables (order of the names).
ALTER TABLE medicuria_integration.partners ADD COLUMN verified_alone_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_partners_verified_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.partners FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('partner_needs_second_person','verified_alone_allowed','VERIFIED');
SELECT pg_temp.m35_drop_check('medicuria_integration.partners','verified_by','created_by');
ALTER TABLE medicuria_integration.partners ADD CONSTRAINT m35_partner_verified_by_other CHECK(verified_by IS NULL OR verified_by<>created_by OR verified_alone_allowed);
ALTER TABLE medicuria_integration.partners ADD COLUMN enabled_alone_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_partners_enabled_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.partners FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('partner_needs_second_person','enabled_alone_allowed','ENABLED');
SELECT pg_temp.m35_drop_check('medicuria_integration.partners','enabled_by','created_by');
ALTER TABLE medicuria_integration.partners ADD CONSTRAINT m35_partner_enabled_by_other CHECK(enabled_by IS NULL OR enabled_by<>created_by OR enabled_alone_allowed);
ALTER TABLE medicuria_integration.api_products ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_api_products_published_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.api_products FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('api_publish_needs_second_person','single_person_allowed','PUBLISHED');
SELECT pg_temp.m35_drop_check('medicuria_integration.api_products','published_by','created_by');
ALTER TABLE medicuria_integration.api_products ADD CONSTRAINT m35_api_published_by_other CHECK(published_by IS NULL OR published_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_integration.mapping_versions ADD COLUMN validated_alone_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_mapping_versions_validated_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.mapping_versions FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('mapping_needs_second_person','validated_alone_allowed','VALIDATED');
SELECT pg_temp.m35_drop_check('medicuria_integration.mapping_versions','validated_by','created_by');
ALTER TABLE medicuria_integration.mapping_versions ADD CONSTRAINT m35_mapping_validated_by_other CHECK(validated_by IS NULL OR validated_by<>created_by OR validated_alone_allowed);
ALTER TABLE medicuria_integration.mapping_versions ADD COLUMN approved_alone_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_mapping_versions_approved_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.mapping_versions FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('mapping_needs_second_person','approved_alone_allowed','APPROVED');
SELECT pg_temp.m35_drop_check('medicuria_integration.mapping_versions','approved_by','created_by');
ALTER TABLE medicuria_integration.mapping_versions ADD CONSTRAINT m35_mapping_approved_by_other CHECK(approved_by IS NULL OR (approved_by<>created_by AND approved_by<>validated_by) OR approved_alone_allowed);
ALTER TABLE medicuria_integration.messages ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_messages_accepted_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.messages FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('message_review_needs_second_person','single_person_allowed','ACCEPTED');
SELECT pg_temp.m35_drop_check('medicuria_integration.messages','reviewed_by','received_by');
ALTER TABLE medicuria_integration.messages ADD CONSTRAINT m35_message_reviewed_by_other CHECK(reviewed_by IS NULL OR reviewed_by<>received_by OR single_person_allowed);
ALTER TABLE medicuria_integration.replay_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_replay_requests_approved_pending_delivery_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.replay_requests FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('replay_review_needs_second_person','single_person_allowed','APPROVED_PENDING_DELIVERY,DENIED');
SELECT pg_temp.m35_drop_check('medicuria_integration.replay_requests','reviewed_by','requested_by');
ALTER TABLE medicuria_integration.replay_requests ADD CONSTRAINT m35_replay_reviewed_by_other CHECK(reviewed_by IS NULL OR reviewed_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_integration.event_types ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_event_types_active_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.event_types FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('event_type_needs_second_person','single_person_allowed','ACTIVE');
SELECT pg_temp.m35_drop_check('medicuria_integration.event_types','activated_by','created_by');
ALTER TABLE medicuria_integration.event_types ADD CONSTRAINT m35_event_type_activated_by_other CHECK(activated_by IS NULL OR activated_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_integration.event_types ADD COLUMN retired_alone_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_event_types_retired_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.event_types FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('event_type_needs_second_person','retired_alone_allowed','RETIRED');
ALTER TABLE medicuria_integration.event_types ADD CONSTRAINT m35_event_type_retired_by_other CHECK(retired_by IS NULL OR retired_by<>created_by OR retired_alone_allowed) NOT VALID;
ALTER TABLE medicuria_integration.dead_letters ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_m35_dead_letters_resolved_stamp BEFORE INSERT OR UPDATE ON medicuria_integration.dead_letters FOR EACH ROW EXECUTE FUNCTION medicuria_integration.second_person_stamp('dead_letter_needs_second_person','single_person_allowed','RESOLVED');
SELECT pg_temp.m35_drop_check('medicuria_integration.dead_letters','resolved_by','created_by');
ALTER TABLE medicuria_integration.dead_letters ADD CONSTRAINT m35_dead_letter_resolved_by_other CHECK(resolved_by IS NULL OR resolved_by<>created_by OR single_person_allowed);
-- Two rules the service asked alone; the database now checks them for every new step.
ALTER TABLE medicuria_integration.partners ADD CONSTRAINT m35_partner_enabled_by_third CHECK(enabled_by IS NULL OR verified_by IS NULL OR enabled_by<>verified_by OR enabled_alone_allowed) NOT VALID;
-- The guards of V404 and V005 let the stamps of the triggers above through; nothing else in them is changed.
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
 -- The stamps are written by second_person_stamp, which runs before this guard and never takes them from the writer.
 allowed_columns:=allowed_columns||ARRAY['single_person_allowed','verified_alone_allowed','enabled_alone_allowed','validated_alone_allowed','approved_alone_allowed'];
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
  OR (to_jsonb(NEW)-ARRAY['status','version','activated_by','retired_by','single_person_allowed','retired_alone_allowed'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','activated_by','retired_by','single_person_allowed','retired_alone_allowed'])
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
  OR (to_jsonb(NEW)-ARRAY['status','version','resolution','resolved_by','resolved_at','single_person_allowed'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','version','resolution','resolved_by','resolved_at','single_person_allowed'])
 THEN RAISE EXCEPTION 'm35_mutation_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- Switching a second person off takes two people: the first asks, another person sends the same change. Nothing is ever edited or removed here.
CREATE TABLE medicuria_integration.second_person_off_requests(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '_needs_second_person$'),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key,base_version)
);
CREATE FUNCTION medicuria_integration.keep_off_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a request to switch a second person off is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
CREATE TRIGGER second_person_off_requests_keep BEFORE UPDATE OR DELETE ON medicuria_integration.second_person_off_requests FOR EACH ROW EXECUTE FUNCTION medicuria_integration.keep_off_request();
CREATE TRIGGER second_person_off_requests_no_truncate BEFORE TRUNCATE ON medicuria_integration.second_person_off_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_integration.keep_off_request();
ALTER TABLE medicuria_integration.second_person_off_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_integration.second_person_off_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_integration.second_person_off_requests FROM PUBLIC;
CREATE POLICY second_person_off_requests_scope ON medicuria_integration.second_person_off_requests FOR ALL TO medicuria_integration_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_integration.second_person_off_requests TO medicuria_integration_runtime;
CREATE FUNCTION medicuria_integration.switching_off_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE was jsonb:='1'::jsonb; base bigint:=0;
BEGIN
 IF NEW.setting_key !~ '_needs_second_person$' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN was:=OLD.value; base:=OLD.version; END IF;
 IF was='1'::jsonb AND NEW.value IS DISTINCT FROM '1'::jsonb AND NOT EXISTS(SELECT 1 FROM medicuria_integration.second_person_off_requests q
   WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.setting_key=NEW.setting_key AND q.base_version=base AND q.requested_by<>NEW.updated_by) THEN
  RAISE EXCEPTION 'm35_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_settings_off_needs_two BEFORE INSERT OR UPDATE ON medicuria_integration.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_integration.switching_off_needs_two();
REVOKE ALL ON FUNCTION medicuria_integration.keep_off_request(),medicuria_integration.switching_off_needs_two() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_integration_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_integration_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
