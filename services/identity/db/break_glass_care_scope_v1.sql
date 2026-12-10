-- M33 emergency access, care-scope link (docs/specs/SPEC-emergency-access.md). Apply after break_glass_v1.sql and
-- workforce_grant_feed_reader_v1.sql, as the owner of medicuria_identity. Seeds nothing. Idempotent.
--
-- The clinical service asks, on each admitted request, which patients the caller's active emergency grant opens. A grant opens a
-- patient only when it carries the permission clinical:emergency-patient-access (which the hospital must list as eligible) and its
-- resource_ref is 'patient:<uuid>'. While the caller is active under a grant, one use is recorded per grant per minute; the exact
-- records read are in the clinical read audit. If a use cannot be recorded the patient is not returned. Anything else returns nothing.
BEGIN;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_grant_feed_reader' AND NOT rolcanlogin AND NOT rolsuper AND NOT rolbypassrls) THEN
  RAISE EXCEPTION 'role medicuria_identity_grant_feed_reader must pre-exist as restricted NOLOGIN (DBA step)';
 END IF;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.break_glass_admit_patients(p_cell uuid,p_fac uuid,p_actor uuid,p_correlation text DEFAULT NULL)
RETURNS SETOF uuid LANGUAGE plpgsql AS $$
DECLARE g record; v_now timestamptz:=clock_timestamp();
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 FOR g IN SELECT grant_id,resource_ref FROM medicuria_identity.break_glass_grants
   WHERE cell_id=p_cell AND facility_id=p_fac AND actor_id=p_actor AND revoked_at IS NULL
    AND v_now>=granted_at AND v_now<expires_at
    AND 'clinical:emergency-patient-access'=ANY(permissions)
    AND resource_ref ~ '^patient:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 LOOP
  IF NOT EXISTS(SELECT 1 FROM medicuria_identity.break_glass_uses u WHERE u.cell_id=p_cell AND u.grant_id=g.grant_id
     AND u.outcome='ALLOWED' AND u.used_at>v_now-interval '1 minute') THEN
   IF NOT medicuria_identity.record_break_glass_use(gen_random_uuid(),g.grant_id,p_cell,p_fac,p_actor,
      'clinical:emergency-patient-access',g.resource_ref,left(p_correlation,120)) THEN CONTINUE; END IF;
  END IF;
  RETURN NEXT substr(g.resource_ref,9)::uuid;
 END LOOP;
END $$;
ALTER FUNCTION medicuria_identity.break_glass_admit_patients(uuid,uuid,uuid,text) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
REVOKE ALL ON FUNCTION medicuria_identity.break_glass_admit_patients(uuid,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.break_glass_admit_patients(uuid,uuid,uuid,text) TO medicuria_identity_grant_feed_reader;
COMMIT;
