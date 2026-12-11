-- MEDICURIA M16 R002 (runtime-authority overlay, NOT a schema migration) - the row-security policies scope of medicuria_referral name their roles.
-- Apply AFTER the V-migrations and the earlier R overlays, as the migration owner.
-- 13 policies were created without a TO clause, so they applied to PUBLIC: any role that was ever given a privilege on one of these tables
-- would have passed through the hospital scope policy without anyone deciding that it should. Each policy is now limited to the roles that
-- hold a privilege on its table today, read from the GRANT statements of this service: medicuria_referral_evidence_issuer, medicuria_referral_runtime.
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
  FROM unnest(ARRAY['medicuria_referral_evidence_issuer', 'medicuria_referral_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying R002', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_referral' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'audit_events', 'authority_proofs', 'commands', 'evidence_requests', 'evidence_settings', 'outbox', 'referral_attachments', 'referral_escalations',
   'referral_links', 'referrals', 'statistics_settings', 'transition_details', 'transition_events']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'R002 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('audit_events', ARRAY['medicuria_referral_evidence_issuer', 'medicuria_referral_runtime']),
   ('authority_proofs', ARRAY['medicuria_referral_evidence_issuer', 'medicuria_referral_runtime']),
   ('commands', ARRAY['medicuria_referral_runtime']),
   ('evidence_requests', ARRAY['medicuria_referral_evidence_issuer']),
   ('evidence_settings', ARRAY['medicuria_referral_evidence_issuer']),
   ('outbox', ARRAY['medicuria_referral_evidence_issuer', 'medicuria_referral_runtime']),
   ('referral_attachments', ARRAY['medicuria_referral_runtime']),
   ('referral_escalations', ARRAY['medicuria_referral_runtime']),
   ('referral_links', ARRAY['medicuria_referral_runtime']),
   ('referrals', ARRAY['medicuria_referral_evidence_issuer', 'medicuria_referral_runtime']),
   ('statistics_settings', ARRAY['medicuria_referral_runtime']),
   ('transition_details', ARRAY['medicuria_referral_runtime']),
   ('transition_events', ARRAY['medicuria_referral_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_referral'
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
  RAISE EXCEPTION 'R002 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY scope ON medicuria_referral.audit_events TO medicuria_referral_evidence_issuer, medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.authority_proofs TO medicuria_referral_evidence_issuer, medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.commands TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.evidence_requests TO medicuria_referral_evidence_issuer;
ALTER POLICY scope ON medicuria_referral.evidence_settings TO medicuria_referral_evidence_issuer;
ALTER POLICY scope ON medicuria_referral.outbox TO medicuria_referral_evidence_issuer, medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.referral_attachments TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.referral_escalations TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.referral_links TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.referrals TO medicuria_referral_evidence_issuer, medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.statistics_settings TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.transition_details TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.transition_events TO medicuria_referral_runtime;
COMMIT;
