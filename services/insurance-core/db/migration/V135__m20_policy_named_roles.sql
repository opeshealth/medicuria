-- MEDICURIA M20 V135 (authority migration: no table, column or row is changed) - the row-security policies scope of medicuria_insurance name their roles.
-- Apply AFTER the earlier V-migrations, as the migration owner.
-- 17 policies were created without a TO clause, so they applied to PUBLIC: any role that was ever given a privilege on one of these tables
-- would have passed through the hospital scope policy without anyone deciding that it should. Each policy is now limited to the roles that
-- hold a privilege on its table today, read from the GRANT statements of this service: medicuria_insurance_runtime.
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
  FROM unnest(ARRAY['medicuria_insurance_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying V135', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_insurance' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'adjudications', 'appeals', 'audit_events', 'authorization_services', 'authorizations', 'claim_relay', 'claim_validations', 'claim_versions',
   'claims', 'commands', 'coverages', 'eligibility_checks', 'outbox', 'payer_rules', 'payers', 'settlements', 'transition_events']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'V135 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('adjudications', ARRAY['medicuria_insurance_runtime']),
   ('appeals', ARRAY['medicuria_insurance_runtime']),
   ('audit_events', ARRAY['medicuria_insurance_runtime']),
   ('authorization_services', ARRAY['medicuria_insurance_runtime']),
   ('authorizations', ARRAY['medicuria_insurance_runtime']),
   ('claim_relay', ARRAY['medicuria_insurance_runtime']),
   ('claim_validations', ARRAY['medicuria_insurance_runtime']),
   ('claim_versions', ARRAY['medicuria_insurance_runtime']),
   ('claims', ARRAY['medicuria_insurance_runtime']),
   ('commands', ARRAY['medicuria_insurance_runtime']),
   ('coverages', ARRAY['medicuria_insurance_runtime']),
   ('eligibility_checks', ARRAY['medicuria_insurance_runtime']),
   ('outbox', ARRAY['medicuria_insurance_runtime']),
   ('payer_rules', ARRAY['medicuria_insurance_runtime']),
   ('payers', ARRAY['medicuria_insurance_runtime']),
   ('settlements', ARRAY['medicuria_insurance_runtime']),
   ('transition_events', ARRAY['medicuria_insurance_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_insurance'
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
  RAISE EXCEPTION 'V135 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY scope ON medicuria_insurance.adjudications TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.appeals TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.audit_events TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.authorization_services TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.authorizations TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.claim_relay TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.claim_validations TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.claim_versions TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.claims TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.commands TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.coverages TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.eligibility_checks TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.outbox TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.payer_rules TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.payers TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.settlements TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.transition_events TO medicuria_insurance_runtime;
COMMIT;
