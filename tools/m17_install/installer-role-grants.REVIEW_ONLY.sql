-- Do not run on production until authority adapters, credential custody, integration and isolation tests pass.
-- The DBA must create a dedicated login outside this file, with no password in source, NOINHERIT, no role memberships, no privileged attributes or owned objects.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_specialty_installer' AND rolcanlogin
 AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'restricted installer login required'; END IF;
 IF EXISTS(SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON m.member=r.oid WHERE r.rolname='medicuria_specialty_installer')
 THEN RAISE EXCEPTION 'installer role membership denied'; END IF;
 IF EXISTS(SELECT 1 FROM pg_class c JOIN pg_roles r ON c.relowner=r.oid WHERE r.rolname='medicuria_specialty_installer')
 OR EXISTS(SELECT 1 FROM pg_namespace n JOIN pg_roles r ON n.nspowner=r.oid WHERE r.rolname='medicuria_specialty_installer')
 OR EXISTS(SELECT 1 FROM pg_proc p JOIN pg_roles r ON p.proowner=r.oid WHERE r.rolname='medicuria_specialty_installer')
 THEN RAISE EXCEPTION 'installer ownership denied'; END IF;
END $guard$;
GRANT USAGE ON SCHEMA medicuria_specialty TO medicuria_specialty_installer;
GRANT SELECT ON medicuria_specialty.package_definitions TO medicuria_specialty_installer;
CREATE POLICY m17_legacy_install_read ON medicuria_specialty.package_definitions FOR SELECT TO medicuria_specialty_installer USING(true);
GRANT SELECT,INSERT ON medicuria_specialty.compiled_definition_installations TO medicuria_specialty_installer;
-- No grants on episodes, assessments, followups, configurations, audit/outbox, owner proofs, or write-fence authority.
COMMIT;
