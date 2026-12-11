-- MEDICURIA M35 V401 (authority migration: no table, column or row is changed) - the row-security policies hospital_scope of medicuria_integration name their roles.
-- Apply AFTER the earlier V-migrations, as the migration owner.
-- 14 policies were created without a TO clause, so they applied to PUBLIC: any role that was ever given a privilege on one of these tables
-- would have passed through the hospital scope policy without anyone deciding that it should. Each policy is now limited to the roles that
-- hold a privilege on its table today, read from the GRANT statements of this service: medicuria_integration_runtime.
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
  FROM unnest(ARRAY['medicuria_integration_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying V401', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_integration' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'api_products', 'audit_events', 'commands', 'dead_letters', 'delivery_attempts', 'delivery_schedules', 'developer_apps', 'event_types',
   'mapping_versions', 'messages', 'outbox', 'partner_proofs', 'partners', 'replay_requests']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'V401 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('api_products', ARRAY['medicuria_integration_runtime']),
   ('audit_events', ARRAY['medicuria_integration_runtime']),
   ('commands', ARRAY['medicuria_integration_runtime']),
   ('dead_letters', ARRAY['medicuria_integration_runtime']),
   ('delivery_attempts', ARRAY['medicuria_integration_runtime']),
   ('delivery_schedules', ARRAY['medicuria_integration_runtime']),
   ('developer_apps', ARRAY['medicuria_integration_runtime']),
   ('event_types', ARRAY['medicuria_integration_runtime']),
   ('mapping_versions', ARRAY['medicuria_integration_runtime']),
   ('messages', ARRAY['medicuria_integration_runtime']),
   ('outbox', ARRAY['medicuria_integration_runtime']),
   ('partner_proofs', ARRAY['medicuria_integration_runtime']),
   ('partners', ARRAY['medicuria_integration_runtime']),
   ('replay_requests', ARRAY['medicuria_integration_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_integration'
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
  RAISE EXCEPTION 'V401 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY hospital_scope ON medicuria_integration.api_products TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.audit_events TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.commands TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.dead_letters TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.delivery_attempts TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.delivery_schedules TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.developer_apps TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.event_types TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.mapping_versions TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.messages TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.outbox TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.partner_proofs TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.partners TO medicuria_integration_runtime;
ALTER POLICY hospital_scope ON medicuria_integration.replay_requests TO medicuria_integration_runtime;
COMMIT;
