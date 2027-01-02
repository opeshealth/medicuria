-- MEDICURIA V111 (additive): the last second-person rules of the health programmes are settings of the hospital (owner order, 2 January 2027).
--  * sharing_second_person_required (ships 1 = another person, as before): what decides what leaves the hospital - the connection, sharing policies, dataset
--    switches, mappings, report routes, resends of stopped messages, Health ID links, reports to the health authority and the adapters of the payer.
--  * grievance_second_person_required (ships 1, as before): a complaint is reviewed by another person than the one who recorded it. The reviewer who took it
--    still decides it, whatever this setting says.
-- The database writes the choice on the record when its first step is taken and checks it there, so a later change never reopens an older record and no
-- caller can choose for itself. Switching either off takes a reason and another person (V110). Every other check stays: purpose, legal basis, evidence,
-- the passed connection test, the approval reference and the patient's consent.
-- The earlier service keeps working: it refuses the same person in every case. Needs V109 and V110. Undo: U111.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE OR REPLACE FUNCTION medicuria_programmes.loose_setting(k text,v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
 SELECT COALESCE((k IN('money_second_person_required','decision_second_person_required','sharing_second_person_required','grievance_second_person_required') AND v='0'::jsonb)
  OR (k='register_single_person_verify' AND v='1'::jsonb),false)
$f$;
-- TG_ARGV: the column that names the person of the first step. Runs after protect_row (order of the names), which refuses a value sent by the caller.
CREATE FUNCTION medicuria_programmes.stamp_single_person_sharing() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE fresh boolean:=TG_OP='INSERT'; now_row jsonb:=to_jsonb(NEW); old_row jsonb;
BEGIN
 IF NOT fresh THEN
  old_row:=to_jsonb(OLD);
  fresh:=now_row->>TG_ARGV[0] IS DISTINCT FROM old_row->>TG_ARGV[0]
   OR (COALESCE(now_row->>'status',now_row->>'state') IN('PROPOSED','UNLINK_PROPOSED','REQUESTED')
     AND COALESCE(now_row->>'status',now_row->>'state') IS DISTINCT FROM COALESCE(old_row->>'status',old_row->>'state'));
 END IF;
 IF fresh THEN
  NEW.single_person_allowed:=EXISTS(SELECT 1 FROM medicuria_programmes.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id
   AND f.setting_key='sharing_second_person_required' AND f.value='0'::jsonb);
 ELSE NEW.single_person_allowed:=OLD.single_person_allowed; END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_programmes.stamp_single_person_sharing() FROM PUBLIC;
ALTER TABLE medicuria_programmes.connections ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.connections DROP CONSTRAINT connection_second_person;
ALTER TABLE medicuria_programmes.connections ADD CONSTRAINT connection_second_person CHECK(approved_by IS NULL OR (approved_by<>created_by OR single_person_allowed));
CREATE TRIGGER z_connections_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.connections FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('created_by');
ALTER TABLE medicuria_programmes.sharing_policies ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.sharing_policies DROP CONSTRAINT policy_second_person;
ALTER TABLE medicuria_programmes.sharing_policies ADD CONSTRAINT policy_second_person CHECK(approved_by IS NULL OR (approved_by<>created_by OR single_person_allowed));
CREATE TRIGGER z_sharing_policies_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.sharing_policies FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('created_by');
ALTER TABLE medicuria_programmes.dataset_switches ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.dataset_switches DROP CONSTRAINT switch_second_person;
ALTER TABLE medicuria_programmes.dataset_switches ADD CONSTRAINT switch_second_person CHECK(state<>'ON' OR (requested_by IS NOT NULL AND approved_by IS NOT NULL AND (approved_by<>requested_by OR single_person_allowed)));
CREATE TRIGGER z_dataset_switches_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.dataset_switches FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('requested_by');
ALTER TABLE medicuria_programmes.mapping_versions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.mapping_versions DROP CONSTRAINT mapping_second_person;
ALTER TABLE medicuria_programmes.mapping_versions ADD CONSTRAINT mapping_second_person CHECK(approved_by IS NULL OR (approved_by<>created_by OR single_person_allowed));
CREATE TRIGGER z_mapping_versions_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.mapping_versions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('created_by');
ALTER TABLE medicuria_programmes.report_routes ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.report_routes DROP CONSTRAINT route_second_person;
ALTER TABLE medicuria_programmes.report_routes ADD CONSTRAINT route_second_person CHECK(approved_by IS NULL OR (approved_by<>created_by OR single_person_allowed));
CREATE TRIGGER z_report_routes_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.report_routes FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('created_by');
ALTER TABLE medicuria_programmes.exchange_exceptions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.exchange_exceptions DROP CONSTRAINT exception_second_person;
ALTER TABLE medicuria_programmes.exchange_exceptions ADD CONSTRAINT exception_second_person CHECK(approved_by IS NULL OR (approved_by<>proposed_by OR single_person_allowed));
CREATE TRIGGER z_exchange_exceptions_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.exchange_exceptions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('proposed_by');
ALTER TABLE medicuria_programmes.identity_links ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_programmes.identity_links DROP CONSTRAINT link_second_person;
ALTER TABLE medicuria_programmes.identity_links ADD CONSTRAINT link_second_person CHECK(decided_by IS NULL OR (decided_by<>proposed_by OR single_person_allowed));
CREATE TRIGGER z_identity_links_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.identity_links FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('proposed_by');
ALTER TABLE medicuria_programmes.sur_report_revisions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
DO $m$
DECLARE con record; dropped int:=0;
BEGIN
 -- The older check has no name of its own; it is found by what it says.
 FOR con IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_programmes.sur_report_revisions'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%approved_by <> created_by%' LOOP
  EXECUTE format('ALTER TABLE medicuria_programmes.sur_report_revisions DROP CONSTRAINT %I',con.conname);dropped:=dropped+1;
 END LOOP;
 IF dropped<>1 THEN RAISE EXCEPTION 'V111: % second-person checks found on sur_report_revisions',dropped; END IF;
END $m$;
ALTER TABLE medicuria_programmes.sur_report_revisions ADD CONSTRAINT sur_report_revisions_second_person CHECK(status NOT IN('SUBMITTED','SUPERSEDED') OR (approved_by IS NOT NULL AND (approved_by<>created_by OR single_person_allowed)));
CREATE TRIGGER z_sur_report_revisions_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.sur_report_revisions FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('created_by');
ALTER TABLE medicuria_programmes.uhc_adapters ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
DO $m$
DECLARE con record; dropped int:=0;
BEGIN
 -- The older check has no name of its own; it is found by what it says.
 FOR con IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_programmes.uhc_adapters'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%approved_by <> created_by%' LOOP
  EXECUTE format('ALTER TABLE medicuria_programmes.uhc_adapters DROP CONSTRAINT %I',con.conname);dropped:=dropped+1;
 END LOOP;
 IF dropped<>1 THEN RAISE EXCEPTION 'V111: % second-person checks found on uhc_adapters',dropped; END IF;
END $m$;
ALTER TABLE medicuria_programmes.uhc_adapters ADD CONSTRAINT uhc_adapters_second_person CHECK(approved_by IS NULL OR (approved_by<>created_by OR single_person_allowed));
CREATE TRIGGER z_uhc_adapters_stamp BEFORE INSERT OR UPDATE ON medicuria_programmes.uhc_adapters FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_sharing('created_by');
-- Complaints: a column of their own, because single_person_allowed on the same table follows decision_second_person_required (V109).
ALTER TABLE medicuria_programmes.applications ADD COLUMN grievance_single_person_allowed boolean NOT NULL DEFAULT false;
CREATE FUNCTION medicuria_programmes.stamp_single_person_grievance() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 NEW.grievance_single_person_allowed:=NEW.kind='GRIEVANCE' AND EXISTS(SELECT 1 FROM medicuria_programmes.facility_settings f WHERE f.cell_id=NEW.cell_id AND f.facility_id=NEW.facility_id
  AND f.setting_key='grievance_second_person_required' AND f.value='0'::jsonb);
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION medicuria_programmes.stamp_single_person_grievance() FROM PUBLIC;
CREATE TRIGGER applications_stamp_grievance BEFORE INSERT ON medicuria_programmes.applications FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.stamp_single_person_grievance();
ALTER TABLE medicuria_programmes.applications DROP CONSTRAINT applications_second_person_review,DROP CONSTRAINT applications_second_person,
 ADD CONSTRAINT applications_second_person_review CHECK(reviewer IS NULL OR reviewer<>created_by OR (single_person_allowed AND kind<>'GRIEVANCE') OR grievance_single_person_allowed),
 ADD CONSTRAINT applications_second_person CHECK(decided_by IS NULL OR decided_by<>created_by OR (single_person_allowed AND kind<>'GRIEVANCE') OR grievance_single_person_allowed);
COMMIT;
