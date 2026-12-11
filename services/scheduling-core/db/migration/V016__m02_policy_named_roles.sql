-- MEDICURIA M02 V016 (authority migration: no table, column or row is changed) - the row-security policies hospital_scope of medicuria_schedule name their roles.
-- Apply AFTER the earlier V-migrations, as the migration owner.
-- 16 policies were created without a TO clause, so they applied to PUBLIC: any role that was ever given a privilege on one of these tables
-- would have passed through the hospital scope policy without anyone deciding that it should. Each policy is now limited to the roles that
-- hold a privilege on its table today, read from the GRANT statements of this service: medicuria_schedule_runtime.
-- USING and WITH CHECK are not touched, so every named role sees and writes exactly the rows it did before.
-- Not named, and unaffected: the audit relay and analytics feed readers. Their generated authority gives them SELECT with their own policy
-- (m34_relay_read, m28_feed_read) on the same cell and facility settings, so the policy changed here never decided what they read.
-- medicuria_schedule_dispatcher (optional, V007) is not named either: it holds SELECT on outbox only and reads it through its own policy
-- dispatcher_read_outbox, which admits every row, so hospital_scope never decided what it sees.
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
  FROM unnest(ARRAY['medicuria_schedule_runtime']) AS w(role_name)
  WHERE NOT EXISTS (SELECT 1 FROM pg_roles r WHERE r.rolname = w.role_name);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'provision % before applying V016', problem;
 END IF;
 SELECT string_agg(c.relname::text, ', ' ORDER BY c.relname::text) INTO problem
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace JOIN pg_roles o ON o.oid = c.relowner
  WHERE n.nspname = 'medicuria_schedule' AND NOT (o.rolsuper OR o.rolbypassrls) AND c.relname::text = ANY (ARRAY[
   'appointment_closure_reasons', 'appointment_extra_slots', 'appointment_links', 'appointments', 'audit_events', 'commands', 'facility_settings',
   'inbox_messages', 'outbox', 'patient_proofs', 'recurrence_rules', 'resources', 'roster_shifts', 'slots', 'staff_resource_map', 'waitlist']);
 IF problem IS NOT NULL THEN
  RAISE EXCEPTION 'V016 refused: the owner of % is subject to row security and relies on the PUBLIC policy', problem;
 END IF;
 SELECT string_agg(DISTINCT COALESCE(g.rolname::text, 'PUBLIC') || ' on ' || c.relname::text, ', ') INTO problem
  FROM (VALUES
   ('appointment_closure_reasons', ARRAY['medicuria_schedule_runtime']),
   ('appointment_extra_slots', ARRAY['medicuria_schedule_runtime']),
   ('appointment_links', ARRAY['medicuria_schedule_runtime']),
   ('appointments', ARRAY['medicuria_schedule_runtime']),
   ('audit_events', ARRAY['medicuria_schedule_runtime']),
   ('commands', ARRAY['medicuria_schedule_runtime']),
   ('facility_settings', ARRAY['medicuria_schedule_runtime']),
   ('inbox_messages', ARRAY['medicuria_schedule_runtime']),
   ('outbox', ARRAY['medicuria_schedule_runtime']),
   ('patient_proofs', ARRAY['medicuria_schedule_runtime']),
   ('recurrence_rules', ARRAY['medicuria_schedule_runtime']),
   ('resources', ARRAY['medicuria_schedule_runtime']),
   ('roster_shifts', ARRAY['medicuria_schedule_runtime']),
   ('slots', ARRAY['medicuria_schedule_runtime']),
   ('staff_resource_map', ARRAY['medicuria_schedule_runtime']),
   ('waitlist', ARRAY['medicuria_schedule_runtime'])) AS want(table_name, role_names)
  JOIN pg_namespace n ON n.nspname = 'medicuria_schedule'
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
  RAISE EXCEPTION 'V016 refused: a role this file does not name holds a table privilege and would lose its rows: %', problem;
 END IF;
END $guard$;
ALTER POLICY hospital_scope ON medicuria_schedule.appointment_closure_reasons TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.appointment_extra_slots TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.appointment_links TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.appointments TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.audit_events TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.commands TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.facility_settings TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.inbox_messages TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.outbox TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.patient_proofs TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.recurrence_rules TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.resources TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.roster_shifts TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.slots TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.staff_resource_map TO medicuria_schedule_runtime;
ALTER POLICY hospital_scope ON medicuria_schedule.waitlist TO medicuria_schedule_runtime;
COMMIT;
