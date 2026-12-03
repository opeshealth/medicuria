BEGIN;
DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['config_values','accounts','proxy_grants','result_releases',
   'correction_requests','commands','audit_events','outbox'] LOOP
  EXECUTE format('ALTER TABLE medicuria_portal.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_portal.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_portal.%I USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA medicuria_portal TO medicuria_portal_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA medicuria_portal TO medicuria_portal_runtime;
GRANT INSERT,UPDATE ON medicuria_portal.config_values,medicuria_portal.accounts,
 medicuria_portal.proxy_grants,medicuria_portal.result_releases,
 medicuria_portal.correction_requests,medicuria_portal.commands TO medicuria_portal_runtime;
GRANT INSERT ON medicuria_portal.audit_events,medicuria_portal.outbox TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.immutable_audit() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.config_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.account_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.grant_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.release_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.correction_guard() FROM PUBLIC;
COMMIT;
