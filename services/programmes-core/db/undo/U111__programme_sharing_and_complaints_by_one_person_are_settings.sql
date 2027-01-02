-- Undo of V111. A record that one person decided alone has no place in the older rules, and a stored value of the two settings none in the older list: this
-- undo stops with an error while there is one.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $u$
DECLARE n bigint;
BEGIN
 SELECT (SELECT count(*) FROM medicuria_programmes.facility_setting_proposals WHERE setting_key IN('sharing_second_person_required','grievance_second_person_required'))
  +(SELECT count(*) FROM medicuria_programmes.applications WHERE kind='GRIEVANCE' AND (reviewer=created_by OR decided_by=created_by))
  +(SELECT count(*) FROM medicuria_programmes.connections WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_programmes.sharing_policies WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_programmes.dataset_switches WHERE approved_by=requested_by)
  +(SELECT count(*) FROM medicuria_programmes.mapping_versions WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_programmes.report_routes WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_programmes.exchange_exceptions WHERE approved_by=proposed_by)
  +(SELECT count(*) FROM medicuria_programmes.identity_links WHERE decided_by=proposed_by)
  +(SELECT count(*) FROM medicuria_programmes.sur_report_revisions WHERE approved_by=created_by)
  +(SELECT count(*) FROM medicuria_programmes.uhc_adapters WHERE approved_by=created_by)
  INTO n;
 IF n>0 THEN RAISE EXCEPTION 'V111 is in use: % rows',n; END IF;
END $u$;
DO $p$ BEGIN IF EXISTS(SELECT 1 FROM medicuria_programmes.second_job_picks) THEN RAISE EXCEPTION 'the hospital picked jobs: keep V111'; END IF; END $p$;
DROP TRIGGER zz_connections_second_jobs ON medicuria_programmes.connections;
ALTER TABLE medicuria_programmes.connections DROP COLUMN second_jobs;
DROP TRIGGER zz_sharing_policies_second_jobs ON medicuria_programmes.sharing_policies;
ALTER TABLE medicuria_programmes.sharing_policies DROP COLUMN second_jobs;
DROP TRIGGER zz_dataset_switches_second_jobs ON medicuria_programmes.dataset_switches;
ALTER TABLE medicuria_programmes.dataset_switches DROP COLUMN second_jobs;
DROP TRIGGER zz_mapping_versions_second_jobs ON medicuria_programmes.mapping_versions;
ALTER TABLE medicuria_programmes.mapping_versions DROP COLUMN second_jobs;
DROP TRIGGER zz_report_routes_second_jobs ON medicuria_programmes.report_routes;
ALTER TABLE medicuria_programmes.report_routes DROP COLUMN second_jobs;
DROP TRIGGER zz_exchange_exceptions_second_jobs ON medicuria_programmes.exchange_exceptions;
ALTER TABLE medicuria_programmes.exchange_exceptions DROP COLUMN second_jobs;
DROP TRIGGER zz_identity_links_second_jobs ON medicuria_programmes.identity_links;
ALTER TABLE medicuria_programmes.identity_links DROP COLUMN second_jobs;
DROP TRIGGER zz_sur_report_revisions_second_jobs ON medicuria_programmes.sur_report_revisions;
ALTER TABLE medicuria_programmes.sur_report_revisions DROP COLUMN second_jobs;
DROP TRIGGER zz_uhc_adapters_second_jobs ON medicuria_programmes.uhc_adapters;
ALTER TABLE medicuria_programmes.uhc_adapters DROP COLUMN second_jobs;
DROP FUNCTION medicuria_programmes.stamp_second_jobs();
DROP TRIGGER z_connections_stamp ON medicuria_programmes.connections;
ALTER TABLE medicuria_programmes.connections DROP CONSTRAINT connection_second_person;
ALTER TABLE medicuria_programmes.connections ADD CONSTRAINT connection_second_person CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.connections DROP COLUMN single_person_allowed;
DROP TRIGGER z_sharing_policies_stamp ON medicuria_programmes.sharing_policies;
ALTER TABLE medicuria_programmes.sharing_policies DROP CONSTRAINT policy_second_person;
ALTER TABLE medicuria_programmes.sharing_policies ADD CONSTRAINT policy_second_person CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.sharing_policies DROP COLUMN single_person_allowed;
DROP TRIGGER z_dataset_switches_stamp ON medicuria_programmes.dataset_switches;
ALTER TABLE medicuria_programmes.dataset_switches DROP CONSTRAINT switch_second_person;
ALTER TABLE medicuria_programmes.dataset_switches ADD CONSTRAINT switch_second_person CHECK(state<>'ON' OR (requested_by IS NOT NULL AND approved_by IS NOT NULL AND approved_by<>requested_by));
ALTER TABLE medicuria_programmes.dataset_switches DROP COLUMN single_person_allowed;
DROP TRIGGER z_mapping_versions_stamp ON medicuria_programmes.mapping_versions;
ALTER TABLE medicuria_programmes.mapping_versions DROP CONSTRAINT mapping_second_person;
ALTER TABLE medicuria_programmes.mapping_versions ADD CONSTRAINT mapping_second_person CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.mapping_versions DROP COLUMN single_person_allowed;
DROP TRIGGER z_report_routes_stamp ON medicuria_programmes.report_routes;
ALTER TABLE medicuria_programmes.report_routes DROP CONSTRAINT route_second_person;
ALTER TABLE medicuria_programmes.report_routes ADD CONSTRAINT route_second_person CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.report_routes DROP COLUMN single_person_allowed;
DROP TRIGGER z_exchange_exceptions_stamp ON medicuria_programmes.exchange_exceptions;
ALTER TABLE medicuria_programmes.exchange_exceptions DROP CONSTRAINT exception_second_person;
ALTER TABLE medicuria_programmes.exchange_exceptions ADD CONSTRAINT exception_second_person CHECK(approved_by IS NULL OR approved_by<>proposed_by);
ALTER TABLE medicuria_programmes.exchange_exceptions DROP COLUMN single_person_allowed;
DROP TRIGGER z_identity_links_stamp ON medicuria_programmes.identity_links;
ALTER TABLE medicuria_programmes.identity_links DROP CONSTRAINT link_second_person;
ALTER TABLE medicuria_programmes.identity_links ADD CONSTRAINT link_second_person CHECK(decided_by IS NULL OR decided_by<>proposed_by);
ALTER TABLE medicuria_programmes.identity_links DROP COLUMN single_person_allowed;
DROP TRIGGER z_sur_report_revisions_stamp ON medicuria_programmes.sur_report_revisions;
ALTER TABLE medicuria_programmes.sur_report_revisions DROP CONSTRAINT sur_report_revisions_second_person;
ALTER TABLE medicuria_programmes.sur_report_revisions ADD CHECK(status NOT IN('SUBMITTED','SUPERSEDED') OR (approved_by IS NOT NULL AND approved_by<>created_by));
ALTER TABLE medicuria_programmes.sur_report_revisions DROP COLUMN single_person_allowed;
DROP TRIGGER z_uhc_adapters_stamp ON medicuria_programmes.uhc_adapters;
ALTER TABLE medicuria_programmes.uhc_adapters DROP CONSTRAINT uhc_adapters_second_person;
ALTER TABLE medicuria_programmes.uhc_adapters ADD CHECK(approved_by IS NULL OR approved_by<>created_by);
ALTER TABLE medicuria_programmes.uhc_adapters DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_programmes.applications DROP CONSTRAINT applications_second_person_review,DROP CONSTRAINT applications_second_person,
 ADD CONSTRAINT applications_second_person_review CHECK(reviewer IS NULL OR reviewer<>created_by OR (single_person_allowed AND kind<>'GRIEVANCE')),
 ADD CONSTRAINT applications_second_person CHECK(decided_by IS NULL OR decided_by<>created_by OR (single_person_allowed AND kind<>'GRIEVANCE'));
DROP TRIGGER applications_stamp_grievance ON medicuria_programmes.applications;
ALTER TABLE medicuria_programmes.applications DROP COLUMN grievance_single_person_allowed;
DROP FUNCTION medicuria_programmes.stamp_single_person_grievance();
DROP FUNCTION medicuria_programmes.stamp_single_person_sharing();
CREATE OR REPLACE FUNCTION medicuria_programmes.loose_setting(k text,v jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $f$
 SELECT COALESCE((k IN('money_second_person_required','decision_second_person_required') AND v='0'::jsonb) OR (k='register_single_person_verify' AND v='1'::jsonb),false)
$f$;
DROP FUNCTION medicuria_programmes.second_jobs_now(uuid,uuid);
DROP TABLE medicuria_programmes.second_job_picks;
DROP FUNCTION medicuria_programmes.keep_second_job_pick();
COMMIT;
