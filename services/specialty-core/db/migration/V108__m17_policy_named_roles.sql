-- MEDICURIA M17 V108 (authority migration: no table, column or row is changed) - the row-security policies scope of medicuria_specialty name their roles.
-- Apply AFTER the earlier V-migrations, as the migration owner.
-- 11 policies were created without a TO clause, so they applied to PUBLIC: any role that was ever given a privilege on one of these tables
-- would have passed through the hospital scope policy without anyone deciding that it should. Each policy is now limited to the roles that
-- hold a privilege on its table today, read from the GRANT statements of this service: medicuria_specialty_runtime.
-- USING and WITH CHECK are not touched, so every named role sees and writes exactly the rows it did before.
-- Not named, and unaffected: the audit relay and analytics feed readers. Their generated authority gives them SELECT with their own policy
-- (m34_relay_read, m28_feed_read) on the same cell and facility settings, so the policy changed here never decided what they read.
-- Left as they are, on purpose: scope on episodes (the typed-record writer is given column SELECT on it by commissioning, outside these
-- migrations) and the policies of correlation_issuers, record_correlations, compiled_definition_installations, typed_episode_bindings and
-- typed_clinical_records, which name their login inside the predicate and whose logins are commissioned per deployment.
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
  FROM unnest(ARRAY['medicuria_specialty_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying V108', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_specialty' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'assessments', 'audit_events', 'closure_reasons', 'commands', 'followups', 'order_links', 'outbox', 'package_activations', 'pathways',
   'statistics_settings', 'transition_events']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'V108 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('assessments', ARRAY['medicuria_specialty_runtime']),
   ('audit_events', ARRAY['medicuria_specialty_runtime']),
   ('closure_reasons', ARRAY['medicuria_specialty_runtime']),
   ('commands', ARRAY['medicuria_specialty_runtime']),
   ('followups', ARRAY['medicuria_specialty_runtime']),
   ('order_links', ARRAY['medicuria_specialty_runtime']),
   ('outbox', ARRAY['medicuria_specialty_runtime']),
   ('package_activations', ARRAY['medicuria_specialty_runtime']),
   ('pathways', ARRAY['medicuria_specialty_runtime']),
   ('statistics_settings', ARRAY['medicuria_specialty_runtime']),
   ('transition_events', ARRAY['medicuria_specialty_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_specialty'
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
  RAISE EXCEPTION 'V108 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY scope ON medicuria_specialty.assessments TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.audit_events TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.closure_reasons TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.commands TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.followups TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.order_links TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.outbox TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.package_activations TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.pathways TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.statistics_settings TO medicuria_specialty_runtime;
ALTER POLICY scope ON medicuria_specialty.transition_events TO medicuria_specialty_runtime;
COMMIT;
