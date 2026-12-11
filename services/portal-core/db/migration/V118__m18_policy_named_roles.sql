-- MEDICURIA M18 V118 (authority migration: no table, column or row is changed) - the row-security policies cell_facility_boundary of medicuria_portal name their roles.
-- Apply AFTER the earlier V-migrations, as the migration owner.
-- 12 policies were created without a TO clause, so they applied to PUBLIC: any role that was ever given a privilege on one of these tables
-- would have passed through the hospital scope policy without anyone deciding that it should. Each policy is now limited to the roles that
-- hold a privilege on its table today, read from the GRANT statements of this service: medicuria_portal_runtime.
-- USING and WITH CHECK are not touched, so every named role sees and writes exactly the rows it did before.
-- Not named, and unaffected: the audit relay and analytics feed readers. Their generated authority gives them SELECT with their own policy
-- (m34_relay_read, m28_feed_read) on the same cell and facility settings, so the policy changed here never decided what they read.
-- The guard refuses, changing nothing, when (1) a named role is missing, (2) a table owner is subject to row security (not superuser, not
-- BYPASSRLS): owner-run functions would then depend on the PUBLIC policy, or (3) any other role holds a privilege on one of these tables:
-- such a role reaches its rows through the PUBLIC policy today and would be locked out. Add it to the role list in a new file instead.
-- ALTER POLICY replaces the role list with the same list each time. Safe to apply again.
BEGIN;
DO $guard$
DECLARE
 problem text;
BEGIN
 SELECT string_agg(w.role_name, ', ' ORDER BY w.role_name) INTO problem
  FROM unnest(ARRAY['medicuria_portal_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying V118', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_portal' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'accounts', 'appointment_requests', 'audit_events', 'commands', 'config_values', 'correction_requests', 'message_threads', 'messages', 'outbox',
   'patient_preferences', 'proxy_grants', 'result_releases']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'V118 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('accounts', ARRAY['medicuria_portal_runtime']),
   ('appointment_requests', ARRAY['medicuria_portal_runtime']),
   ('audit_events', ARRAY['medicuria_portal_runtime']),
   ('commands', ARRAY['medicuria_portal_runtime']),
   ('config_values', ARRAY['medicuria_portal_runtime']),
   ('correction_requests', ARRAY['medicuria_portal_runtime']),
   ('message_threads', ARRAY['medicuria_portal_runtime']),
   ('messages', ARRAY['medicuria_portal_runtime']),
   ('outbox', ARRAY['medicuria_portal_runtime']),
   ('patient_preferences', ARRAY['medicuria_portal_runtime']),
   ('proxy_grants', ARRAY['medicuria_portal_runtime']),
   ('result_releases', ARRAY['medicuria_portal_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_portal'
  JOIN pg_class c ON c.relnamespace = n.oid AND c.relname::text = want.table_name
  CROSS JOIN LATERAL (
   SELECT a.grantee, a.privilege_type FROM aclexplode(c.relacl) AS a
   UNION ALL
   SELECT a.grantee, a.privilege_type FROM pg_attribute att CROSS JOIN LATERAL aclexplode(att.attacl) AS a
    WHERE att.attrelid = c.oid AND att.attnum > 0 AND NOT att.attisdropped) AS held
  LEFT JOIN pg_roles g ON g.oid = held.grantee
  WHERE held.grantee <> c.relowner
   AND NOT COALESCE(g.rolsuper OR g.rolbypassrls, false)
   AND (g.rolname IS NULL OR g.rolname::text <> ALL (want.role_names))
   AND NOT (held.privilege_type = 'SELECT' AND EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid
        AND p.polname IN ('m34_relay_read', 'm28_feed_read', 'dispatcher_read_outbox') AND held.grantee = ANY (p.polroles)));
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'V118 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY cell_facility_boundary ON medicuria_portal.accounts TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.appointment_requests TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.audit_events TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.commands TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.config_values TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.correction_requests TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.message_threads TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.messages TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.outbox TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.patient_preferences TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.proxy_grants TO medicuria_portal_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_portal.result_releases TO medicuria_portal_runtime;
COMMIT;
