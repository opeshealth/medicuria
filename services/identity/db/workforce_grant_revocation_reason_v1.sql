-- MEDICURIA M33 additive: persisted revocation reason. Apply after workforce_grant_admin_v1.sql
-- as the same non-superuser owner role. revoke_workforce_grant has no reason parameter and is
-- left untouched; this wrapper revokes (audit chain entry included) and records the reason in
-- the same transaction. Append-only, forced RLS by cell, runtime has SELECT only.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.revoke_workforce_grant(uuid,uuid,uuid,uuid)') IS NULL THEN
  RAISE EXCEPTION 'apply workforce_grant_admin_v1.sql first';
 END IF;
END $g$;
CREATE TABLE IF NOT EXISTS medicuria_identity.grant_revocation_reasons(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, actor_id uuid NOT NULL,
 grant_revision bigint NOT NULL CHECK(grant_revision>=1),
 reason varchar(500) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 500),
 admin_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,actor_id,grant_revision));
DROP TRIGGER IF EXISTS revocation_reasons_no_change ON medicuria_identity.grant_revocation_reasons;
CREATE TRIGGER revocation_reasons_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.grant_revocation_reasons
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.admin_audit_immutable();
REVOKE ALL ON medicuria_identity.grant_revocation_reasons FROM PUBLIC;
GRANT SELECT ON medicuria_identity.grant_revocation_reasons TO medicuria_identity_admin_runtime;
ALTER TABLE medicuria_identity.grant_revocation_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_identity.grant_revocation_reasons FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS m33_cell_scope ON medicuria_identity.grant_revocation_reasons;
CREATE POLICY m33_cell_scope ON medicuria_identity.grant_revocation_reasons
 USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid);

CREATE OR REPLACE FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(p_cell uuid,p_fac uuid,
 p_actor uuid,p_admin uuid,p_reason text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE v_rev bigint; v_before bigint;
BEGIN
 IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
  RAISE EXCEPTION 'REASON_REQUIRED' USING ERRCODE='23514'; END IF;
 SELECT grant_revision INTO v_before FROM medicuria_identity.workforce_grants
  WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor;
 v_rev:=medicuria_identity.revoke_workforce_grant(p_cell,p_fac,p_actor,p_admin);
 IF v_before IS NOT NULL AND v_rev>v_before THEN
  INSERT INTO medicuria_identity.grant_revocation_reasons(cell_id,facility_id,actor_id,grant_revision,reason,admin_id)
   VALUES(p_cell,p_fac,p_actor,v_rev,btrim(p_reason),p_admin);
 END IF;
 RETURN v_rev;
END $$;
ALTER FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(uuid,uuid,uuid,uuid,text)
 SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
REVOKE ALL ON FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(uuid,uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.revoke_workforce_grant_with_reason(uuid,uuid,uuid,uuid,text) TO medicuria_identity_admin_runtime;
COMMIT;
