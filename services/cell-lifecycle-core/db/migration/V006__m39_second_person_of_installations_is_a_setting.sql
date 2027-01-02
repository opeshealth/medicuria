-- MEDICURIA V006 (M39, additive): each second-person rule of installations is a setting (owner order, 2 January 2027). All five ship 1: another person, as before.
--   installation_request_needs_second_person   a new installation is approved by another person than the one who asked
--   installation_check_needs_second_person     the eight checks are closed by another person than the one who opened them
--   installation_config_needs_second_person    a configuration is approved by another person than its author
--   release_needs_second_person                a release is approved by another person than the one who registered it
--   installation_move_needs_second_person      a move is switched over by another person than its planner
-- Not a choice: the receipt of a fence comes from the server of that installation and never from the person who gave the order (V003): it is a proof, no decision.
-- The eight checks, the equal digests and the rising epochs stay. The rule in force is stamped on the row at the decision, always from the setting and
-- never from what the writer sent; the checks read the stamp. Switching a rule off takes two people. This service had no settings: the tables are new.
-- Stored rows are not changed. The earlier service keeps working: it refuses the same person in every case. Undo: U006.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_fleet.facility_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '^[a-z][a-z0-9_]{2,59}$'),
 value jsonb NOT NULL CHECK(jsonb_typeof(value)='number' AND octet_length(value::text)<=16384),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key)
);
CREATE TABLE medicuria_fleet.facility_setting_history(
 change_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 previous_value jsonb,
 value jsonb NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,setting_key,version),
 UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE FUNCTION medicuria_fleet.protect_facility_settings() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_TABLE_NAME='facility_setting_history' OR TG_OP IN('DELETE','TRUNCATE') THEN
  RAISE EXCEPTION 'facility setting history is permanent' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF NEW.version<>OLD.version+1 OR (NEW.cell_id,NEW.facility_id,NEW.setting_key) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.setting_key) THEN
  RAISE EXCEPTION 'facility setting version must advance by one' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_settings_protect BEFORE UPDATE OR DELETE ON medicuria_fleet.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.protect_facility_settings();
CREATE TRIGGER facility_settings_no_truncate BEFORE TRUNCATE ON medicuria_fleet.facility_settings FOR EACH STATEMENT EXECUTE FUNCTION medicuria_fleet.protect_facility_settings();
CREATE TRIGGER facility_setting_history_protect BEFORE UPDATE OR DELETE ON medicuria_fleet.facility_setting_history FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.protect_facility_settings();
CREATE TRIGGER facility_setting_history_no_truncate BEFORE TRUNCATE ON medicuria_fleet.facility_setting_history FOR EACH STATEMENT EXECUTE FUNCTION medicuria_fleet.protect_facility_settings();
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['facility_settings','facility_setting_history'] LOOP
  EXECUTE format('ALTER TABLE medicuria_fleet.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_fleet.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_fleet.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY facility_settings_scope ON medicuria_fleet.%I FOR ALL TO medicuria_fleet_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_fleet.facility_settings TO medicuria_fleet_runtime;
GRANT SELECT,INSERT ON medicuria_fleet.facility_setting_history TO medicuria_fleet_runtime;
REVOKE ALL ON FUNCTION medicuria_fleet.protect_facility_settings() FROM PUBLIC;

-- The stamp. Arguments: the setting, the column of the person who decides, the column of the stamp. Written at the decision, always from the setting.
CREATE FUNCTION medicuria_fleet.second_person_stamp() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE n jsonb:=to_jsonb(NEW); o jsonb; stamp boolean:=false; who text:=to_jsonb(NEW)->>TG_ARGV[1];
BEGIN
 IF TG_OP='UPDATE' THEN o:=to_jsonb(OLD); stamp:=(o->>TG_ARGV[2])::boolean; END IF;
 IF who IS NOT NULL AND (o IS NULL OR who IS DISTINCT FROM o->>TG_ARGV[1]) THEN
  stamp:=EXISTS(SELECT 1 FROM medicuria_fleet.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id AND f.setting_key=TG_ARGV[0] AND f.value='0'::jsonb);
 END IF;
 RETURN jsonb_populate_record(NEW,jsonb_build_object(TG_ARGV[2],stamp));
END $f$;
REVOKE ALL ON FUNCTION medicuria_fleet.second_person_stamp() FROM PUBLIC;
-- Their names run before the guards of the tables (order of the names).
ALTER TABLE medicuria_fleet.provisioning_requests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_provisioning_requests_second_person BEFORE INSERT OR UPDATE ON medicuria_fleet.provisioning_requests FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.second_person_stamp('installation_request_needs_second_person','approved_by','single_person_allowed');
ALTER TABLE medicuria_fleet.provisioning_requests DROP CONSTRAINT provisioning_checker_independent,
 ADD CONSTRAINT provisioning_checker_independent CHECK(approved_by IS NULL OR approved_by<>requested_by OR single_person_allowed);
ALTER TABLE medicuria_fleet.qualifications ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_qualifications_second_person BEFORE INSERT OR UPDATE ON medicuria_fleet.qualifications FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.second_person_stamp('installation_check_needs_second_person','completed_by','single_person_allowed');
ALTER TABLE medicuria_fleet.qualifications DROP CONSTRAINT qualification_completer_independent,
 ADD CONSTRAINT qualification_completer_independent CHECK(completed_by IS NULL OR completed_by<>started_by OR single_person_allowed);
ALTER TABLE medicuria_fleet.cell_configs ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_cell_configs_second_person BEFORE INSERT OR UPDATE ON medicuria_fleet.cell_configs FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.second_person_stamp('installation_config_needs_second_person','approved_by','single_person_allowed');
ALTER TABLE medicuria_fleet.cell_configs DROP CONSTRAINT config_approver_independent,
 ADD CONSTRAINT config_approver_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_fleet.release_manifests ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_release_manifests_second_person BEFORE INSERT OR UPDATE ON medicuria_fleet.release_manifests FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.second_person_stamp('release_needs_second_person','approved_by','single_person_allowed');
ALTER TABLE medicuria_fleet.release_manifests DROP CONSTRAINT manifest_checker_independent,
 ADD CONSTRAINT manifest_checker_independent CHECK(approved_by IS NULL OR approved_by<>created_by OR single_person_allowed);
ALTER TABLE medicuria_fleet.migrations ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
CREATE TRIGGER a_migrations_second_person BEFORE INSERT OR UPDATE ON medicuria_fleet.migrations FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.second_person_stamp('installation_move_needs_second_person','switch_approved_by','single_person_allowed');
ALTER TABLE medicuria_fleet.migrations DROP CONSTRAINT switch_independent,
 ADD CONSTRAINT switch_independent CHECK(switch_approved_by IS NULL OR switch_approved_by<>planned_by OR single_person_allowed);
-- The guard of V002, which now lets the stamp of the trigger above through.
CREATE OR REPLACE FUNCTION medicuria_fleet.protect_cell_config() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm39_immutable_record: cell configurations are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF to_jsonb(NEW)-'status'-'approved_by'-'approved_at'-'version'-'single_person_allowed' IS DISTINCT FROM to_jsonb(OLD)-'status'-'approved_by'-'approved_at'-'version'-'single_person_allowed'
 THEN RAISE EXCEPTION 'm39_immutable_record: configuration content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='DRAFT' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status='SUPERSEDED'))
 THEN RAISE EXCEPTION 'm39_invalid_transition: % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;

-- Switching a second person off takes two people: the first asks, another person sends the same change. Nothing is ever edited or removed here.
CREATE TABLE medicuria_fleet.second_person_off_requests(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 setting_key varchar(60) NOT NULL CHECK(setting_key ~ '_needs_second_person$'),
 base_version bigint NOT NULL CHECK(base_version>=0),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,setting_key,base_version)
);
CREATE FUNCTION medicuria_fleet.keep_off_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'a request to switch a second person off is permanent' USING ERRCODE='integrity_constraint_violation'; END $t$;
CREATE TRIGGER second_person_off_requests_keep BEFORE UPDATE OR DELETE ON medicuria_fleet.second_person_off_requests FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.keep_off_request();
CREATE TRIGGER second_person_off_requests_no_truncate BEFORE TRUNCATE ON medicuria_fleet.second_person_off_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_fleet.keep_off_request();
ALTER TABLE medicuria_fleet.second_person_off_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_fleet.second_person_off_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_fleet.second_person_off_requests FROM PUBLIC;
CREATE POLICY second_person_off_requests_scope ON medicuria_fleet.second_person_off_requests FOR ALL TO medicuria_fleet_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_fleet.second_person_off_requests TO medicuria_fleet_runtime;
CREATE FUNCTION medicuria_fleet.switching_off_needs_two() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE was jsonb:='1'::jsonb; base bigint:=0;
BEGIN
 IF NEW.setting_key !~ '_needs_second_person$' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN was:=OLD.value; base:=OLD.version; END IF;
 IF was='1'::jsonb AND NEW.value IS DISTINCT FROM '1'::jsonb AND NOT EXISTS(SELECT 1 FROM medicuria_fleet.second_person_off_requests q
   WHERE q.cell_id=NEW.cell_id AND q.facility_id=NEW.facility_id AND q.setting_key=NEW.setting_key AND q.base_version=base AND q.requested_by<>NEW.updated_by) THEN
  RAISE EXCEPTION 'm39_setting_needs_second_person: %',NEW.setting_key USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER facility_settings_off_needs_two BEFORE INSERT OR UPDATE ON medicuria_fleet.facility_settings FOR EACH ROW EXECUTE FUNCTION medicuria_fleet.switching_off_needs_two();
REVOKE ALL ON FUNCTION medicuria_fleet.keep_off_request(),medicuria_fleet.switching_off_needs_two() FROM PUBLIC;
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_fleet_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_fleet_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
