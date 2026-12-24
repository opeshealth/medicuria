-- MEDICURIA M32 R003 (runtime-authority overlay, NOT a schema migration) - the row-security policies of the consent follow-up tables name their role.
-- Apply AFTER the V-migrations and the earlier R overlays, as the migration owner.
-- V008 created cell_facility_boundary on two tables without a TO clause, so it applied to PUBLIC, the fault R002 corrected on the other tables.
-- Each policy is now limited to the only role that holds a privilege on its table, read from the GRANT statements of V008: medicuria_privacy_runtime.
-- USING and WITH CHECK are not touched, so that role sees and writes exactly the rows it did before.
-- The guard is the one of R002: it refuses, changing nothing, when the role is missing, when a table owner is subject to row security, or when
-- any other role holds a privilege on one of these tables. Add such a role to the role list in a new file instead.
-- ALTER POLICY replaces the role list with the same list each time. Safe to apply again.
BEGIN;
DO $guard$
DECLARE
 problem text;
BEGIN
 SELECT string_agg(w.role_name, ', ' ORDER BY w.role_name) INTO problem
  FROM unnest(ARRAY['medicuria_privacy_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying R003', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_privacy' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'consent_followup_settings', 'consent_followups']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'R003 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('consent_followup_settings', ARRAY['medicuria_privacy_runtime']),
   ('consent_followups', ARRAY['medicuria_privacy_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_privacy'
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
  RAISE EXCEPTION 'R003 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY cell_facility_boundary ON medicuria_privacy.consent_followup_settings TO medicuria_privacy_runtime;
ALTER POLICY cell_facility_boundary ON medicuria_privacy.consent_followups TO medicuria_privacy_runtime;
COMMIT;
