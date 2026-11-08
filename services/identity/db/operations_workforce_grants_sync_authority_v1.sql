-- SYNQORIA M33 sync feed, OPERATIONS side. Apply to the hospital-cell OPERATIONS database
-- as the operations schema owner AFTER operations-core V002. This is a deployment script,
-- NOT a Flyway migration (operations-core migration ranges belong to other modules).
-- synqoria_operations_runtime stays SELECT-only on workforce_grants and is NOT granted
-- anything here. Writes are possible only for the distinct NOLOGIN authority role
-- synqoria_operations_grant_sync (DBA pre-creates it plus a separate LOGIN principal that
-- may SET ROLE to it). Monotonic: a feed row applies only if its grant_revision is higher,
-- so replays and out-of-order feeds are harmless; no DELETE; identity columns immutable.
BEGIN;
DO $r$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='synqoria_operations_grant_sync'
   AND NOT rolcanlogin AND NOT rolbypassrls AND NOT rolsuper) THEN
  RAISE EXCEPTION 'role synqoria_operations_grant_sync must pre-exist as restricted NOLOGIN (DBA step)';
 END IF;
 IF to_regclass('synqoria_operations.workforce_grants') IS NULL THEN
  RAISE EXCEPTION 'apply operations-core V002 first';
 END IF;
END $r$;
GRANT USAGE ON SCHEMA synqoria_operations TO synqoria_operations_grant_sync;
GRANT SELECT,INSERT ON synqoria_operations.workforce_grants TO synqoria_operations_grant_sync;
GRANT UPDATE(grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref,reviewed_at)
 ON synqoria_operations.workforce_grants TO synqoria_operations_grant_sync;
DROP POLICY IF EXISTS grant_sync_select ON synqoria_operations.workforce_grants;
DROP POLICY IF EXISTS grant_sync_insert ON synqoria_operations.workforce_grants;
DROP POLICY IF EXISTS grant_sync_update ON synqoria_operations.workforce_grants;
CREATE POLICY grant_sync_select ON synqoria_operations.workforce_grants FOR SELECT TO synqoria_operations_grant_sync
 USING(cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);
CREATE POLICY grant_sync_insert ON synqoria_operations.workforce_grants FOR INSERT TO synqoria_operations_grant_sync
 WITH CHECK(cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);
CREATE POLICY grant_sync_update ON synqoria_operations.workforce_grants FOR UPDATE TO synqoria_operations_grant_sync
 USING(cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);

-- Returns true if applied, false if the incoming revision was not newer (no-op).
CREATE OR REPLACE FUNCTION synqoria_operations.apply_workforce_grant_feed_row(
 p_cell uuid,p_fac uuid,p_actor uuid,p_rev bigint,p_perms text[],p_active boolean,
 p_from timestamptz,p_until timestamptz,p_valid_until timestamptz,p_approved_by uuid,p_source text,p_reviewed timestamptz)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
 INSERT INTO synqoria_operations.workforce_grants AS w(cell_id,facility_id,actor_id,grant_revision,permissions,active,
   shift_from,shift_until,valid_until,approved_by,source_ref,reviewed_at)
  VALUES(p_cell,p_fac,p_actor,p_rev,p_perms,p_active,p_from,p_until,p_valid_until,p_approved_by,p_source,p_reviewed)
 ON CONFLICT(cell_id,facility_id,actor_id) DO UPDATE SET grant_revision=EXCLUDED.grant_revision,
   permissions=EXCLUDED.permissions,active=EXCLUDED.active,shift_from=EXCLUDED.shift_from,
   shift_until=EXCLUDED.shift_until,valid_until=EXCLUDED.valid_until,approved_by=EXCLUDED.approved_by,
   source_ref=EXCLUDED.source_ref,reviewed_at=EXCLUDED.reviewed_at
  WHERE w.grant_revision<EXCLUDED.grant_revision;
 GET DIAGNOSTICS n=ROW_COUNT;
 RETURN n=1;
END $$;
REVOKE ALL ON FUNCTION synqoria_operations.apply_workforce_grant_feed_row(uuid,uuid,uuid,bigint,text[],boolean,timestamptz,timestamptz,timestamptz,uuid,text,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION synqoria_operations.apply_workforce_grant_feed_row(uuid,uuid,uuid,bigint,text[],boolean,timestamptz,timestamptz,timestamptz,uuid,text,timestamptz) TO synqoria_operations_grant_sync;
COMMIT;
