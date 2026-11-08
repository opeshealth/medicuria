BEGIN;
DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['config_values','accounts','proxy_grants','result_releases',
   'correction_requests','commands','audit_events','outbox'] LOOP
  EXECUTE format('ALTER TABLE synqoria_portal.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE synqoria_portal.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON synqoria_portal.%I USING
   (cell_id::text=current_setting(''synqoria.cell'',true) AND
    facility_id::text=current_setting(''synqoria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''synqoria.cell'',true) AND
    facility_id::text=current_setting(''synqoria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT USAGE ON SCHEMA synqoria_portal TO synqoria_portal_runtime;
GRANT SELECT ON ALL TABLES IN SCHEMA synqoria_portal TO synqoria_portal_runtime;
GRANT INSERT,UPDATE ON synqoria_portal.config_values,synqoria_portal.accounts,
 synqoria_portal.proxy_grants,synqoria_portal.result_releases,
 synqoria_portal.correction_requests,synqoria_portal.commands TO synqoria_portal_runtime;
GRANT INSERT ON synqoria_portal.audit_events,synqoria_portal.outbox TO synqoria_portal_runtime;
REVOKE ALL ON FUNCTION synqoria_portal.immutable_audit() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.config_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.account_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.grant_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.release_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.correction_guard() FROM PUBLIC;
COMMIT;
