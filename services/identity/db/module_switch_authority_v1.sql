-- MEDICURIA M33 additive: who may switch a module of the hospital off and on. Apply after access_decisions_v1.sql, as the same owner. Safe to apply again.
-- Names nobody and writes no authority row.
--   IT administrator        whoever may prepare staff accounts (ONBOARD), by an authority row or by a running approved job;
--   hospital director       the installed director accounts (bg_authorities.reviews_by_setting), or a running approved job with the director's right
--                           identity:emergency_access_overview. An acting director is not one of them, as in bg_director_reviews;
--   hospital administrator  a person with the new flag m33_authorities.can_switch_modules, off by default and given at commissioning.
-- The flag gives nothing else: m33s_authority does not know it. The switches themselves are in the sign-in database (V443).
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.bg_director_reviews(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply access_decisions_v1.sql first'; END IF;
END $g$;
ALTER TABLE medicuria_identity.m33_authorities ADD COLUMN IF NOT EXISTS can_switch_modules boolean NOT NULL DEFAULT false;
CREATE OR REPLACE FUNCTION medicuria_identity.module_switch_authority(p_cell uuid,p_fac uuid,p_who uuid) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 PERFORM medicuria_identity.m33s_scope(p_cell,p_fac);
 IF EXISTS(SELECT 1 FROM medicuria_identity.m33_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.admin_id=p_who
   AND a.active AND a.valid_until>clock_timestamp() AND (a.can_onboard OR a.can_switch_modules))
  OR EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_who
   AND a.reviews_by_setting AND a.active AND a.valid_until>clock_timestamp())
  OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'m33:account_onboard')
  OR medicuria_identity.staff_job_authority(p_cell,p_fac,p_who,'identity:emergency_access_overview') THEN RETURN; END IF;
 RAISE EXCEPTION 'AUTHORITY_DENIED:MODULE_SWITCH' USING ERRCODE='42501';
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.module_switch_authority(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.module_switch_authority(uuid,uuid,uuid) TO medicuria_identity_m33_screens_runtime;
COMMIT;
