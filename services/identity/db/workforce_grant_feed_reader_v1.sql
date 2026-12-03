-- MEDICURIA M33 sync feed, IDENTITY side (apply as the identity admin owner role).
-- Read-only authority for the sync job. It sees only rows of the cell named by the
-- medicuria.cell GUC (forced RLS m33_cell_scope). It cannot write anything.
-- The DBA creates the NOLOGIN role and a distinct LOGIN principal that may SET it.
BEGIN;
DO $r$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_grant_feed_reader'
   AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper) THEN
  RAISE EXCEPTION 'role medicuria_identity_grant_feed_reader must pre-exist as restricted NOLOGIN (DBA step)';
 END IF;
 IF to_regclass('medicuria_identity.workforce_grants_feed') IS NULL THEN
  RAISE EXCEPTION 'apply workforce_grant_admin_v1.sql first';
 END IF;
END $r$;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_grant_feed_reader;
GRANT SELECT ON medicuria_identity.workforce_grants TO medicuria_identity_grant_feed_reader;
GRANT SELECT ON medicuria_identity.workforce_grants_feed TO medicuria_identity_grant_feed_reader;
COMMIT;
