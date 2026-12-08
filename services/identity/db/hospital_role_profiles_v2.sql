-- MEDICURIA M33 additive (v2 of the hospital role profiles): the statistics duties. Apply after hospital_role_profiles_v1.sql, as the same
-- non-superuser owner role; safe to apply again. hospital_role_profiles_v1.sql is not changed.
-- 1. A profile may name the work areas of the statistics services too (analytics, scheduling, referrals, programmes, specialty), and up to 16.
-- 2. Separation of duty for hospital statistics, in the database: a profile that prepares figures (m28:stat_prepare, m28:stat_manual_entry,
--    m28:stat_correction) never approves (m28:stat_approve, m28:stat_manual_review) or submits (m28:stat_submit), and an approver never submits.
--    Rows saved before this script are left as they were (NOT VALID) and checked only when no existing row breaks the rule.
-- 3. The standard set gains STATISTICIAN, STATISTICS_APPROVER and STATISTICS_SUBMITTER. As before, installing adds only missing profiles and
--    catalog entries, never changes an existing one, and grants nobody anything: a request and a second person are still needed.
-- Nothing is installed by this script.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.role_profiles') IS NULL OR to_regprocedure('medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid)') IS NULL THEN
  RAISE EXCEPTION 'apply hospital_role_profiles_v1.sql first';
 END IF;
END $g$;
-- The work-area list of v1 is an unnamed column check; it is replaced by a named one with the wider list.
DO $a$
DECLARE c text;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_identity.role_profiles'::regclass AND contype='c'
   AND conname<>'role_profiles_audiences_allowed' AND pg_get_constraintdef(oid) LIKE '%audiences <@%' LOOP
  EXECUTE format('ALTER TABLE medicuria_identity.role_profiles DROP CONSTRAINT %I',c);
 END LOOP;
END $a$;
ALTER TABLE medicuria_identity.role_profiles DROP CONSTRAINT IF EXISTS role_profiles_audiences_allowed;
ALTER TABLE medicuria_identity.role_profiles ADD CONSTRAINT role_profiles_audiences_allowed CHECK(array_length(audiences,1) BETWEEN 1 AND 16
 AND audiences <@ ARRAY['clinical','operations','pharmacy','nutrition','audit','integration','offline','reliability',
  'analytics','scheduling','referrals','programmes','specialty']);
ALTER TABLE medicuria_identity.role_profiles DROP CONSTRAINT IF EXISTS statistics_separation_of_duty;
ALTER TABLE medicuria_identity.role_profiles ADD CONSTRAINT statistics_separation_of_duty CHECK(
 NOT (permissions && ARRAY['m28:stat_prepare','m28:stat_manual_entry','m28:stat_correction']::text[]
      AND permissions && ARRAY['m28:stat_approve','m28:stat_manual_review','m28:stat_submit']::text[])
 AND NOT (permissions && ARRAY['m28:stat_approve','m28:stat_manual_review']::text[] AND permissions && ARRAY['m28:stat_submit']::text[])) NOT VALID;
DO $v$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.role_profiles WHERE
   (permissions && ARRAY['m28:stat_prepare','m28:stat_manual_entry','m28:stat_correction']::text[]
    AND permissions && ARRAY['m28:stat_approve','m28:stat_manual_review','m28:stat_submit']::text[])
   OR (permissions && ARRAY['m28:stat_approve','m28:stat_manual_review']::text[] AND permissions && ARRAY['m28:stat_submit']::text[])) THEN
  ALTER TABLE medicuria_identity.role_profiles VALIDATE CONSTRAINT statistics_separation_of_duty;
 END IF;
END $v$;

-- Adds missing catalog entries and missing profiles. An existing profile is never changed, so a hospital's
-- own edits and its switched-off profiles and permissions stay as they are. Returns the number of profiles added.
CREATE OR REPLACE FUNCTION medicuria_identity.install_standard_role_profiles(p_cell uuid,p_fac uuid,p_admin uuid) RETURNS integer
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_added integer; v_all jsonb;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 WITH s(code,category,en,fr,audiences,permissions) AS MATERIALIZED (VALUES
  ('LAB_TECHNICIAN_BENCH','CLINICAL','Laboratory technician (assigned patients)','Technicien de laboratoire (patients attribués)','clinical',
   'lab:read,lab:specimen,lab:result_enter,lab:result_submit,patient:read,patient:view,facility:view'),
  ('LAB_TECHNICIAN_FACILITY','CLINICAL','Laboratory technician (whole facility)','Technicien de laboratoire (tout l''établissement)','clinical',
   'lab:read,lab:facility,lab:specimen,lab:result_enter,lab:result_submit,patient:read,patient:view,facility:view'),
  ('LAB_VERIFIER_FACILITY','CLINICAL','Laboratory result verifier (whole facility)','Vérificateur des résultats de laboratoire (tout l''établissement)','clinical',
   'lab:read,lab:facility,lab:verify,lab:release,lab:amend,lab:critical_sweep,patient:read,patient:view,facility:view'),
  ('DOCTOR','CLINICAL','Doctor (assigned patients, inbox)','Médecin (patients attribués, boîte de réception)','clinical,operations',
   'patient:read,patient:view,facility:view,encounter.read,encounter.worklist,encounter.write,note.read,note.write,observation.read,observation.write,diagnosis:read,diagnosis:record,diagnosis:correct,lab:read,lab:order,lab:critical_ack,medication:read,m37:inbox'),
  ('NURSE_MEDICATION','CLINICAL','Nurse giving medicines (assigned patients, inbox)','Infirmier administrant les médicaments (patients attribués, boîte de réception)','clinical,operations',
   'patient:read,patient:view,facility:view,medication:read,medication:check,medication:administer,medication:correct,medication:dose:outcome,m37:inbox'),
  ('PHARMACIST','CLINICAL','Pharmacist (medicines of the facility)','Pharmacien (médicaments de l''établissement)','clinical,pharmacy',
   'patient:read,patient:view,facility:view,medication:read,medication:facility,medication:release:request,medication:release:consume,medication:release:read,medication:release:confirm'),
  ('STORES_CLERK','OPERATIONS','Stores clerk','Magasinier','operations',
   'm22:read,m22:create,m22:receive,m22:issue,m22:transfer,m22:count,m22:reserve,m22:return'),
  ('STORES_APPROVER','OPERATIONS','Stores approver','Approbateur des stocks','operations',
   'm22:read,m22:approve,m22:release,m22:adjust'),
  ('PLATFORM_ADMINISTRATOR','ADMINISTRATION','Platform administrator (no clinical access)','Administrateur de la plateforme (sans accès clinique)','reliability',
   'm40:health_read,m40:telemetry_read,m40:backup_read,m40:recovery_read'),
  ('AUDITOR','ADMINISTRATION','Auditor (audit records only)','Auditeur (journaux d''audit uniquement)','audit',
   'm34:read,m34:search,m34:timeline'),
  -- Hospital statistics: three people, three duties. The statistician prepares and corrects the figures and may open the patient records behind
  -- one (statistics:detail, reason asked and audited); the approver checks them against the same facility aggregates; the submitter sends the
  -- approved report and keeps the templates. Nobody holds two of prepare, approve and submit.
  ('STATISTICIAN','CLINICAL','Statistician (prepares the hospital statistics)','Statisticien (prépare les statistiques de l''hôpital)',
   'analytics,clinical,operations,pharmacy,scheduling,referrals,programmes,specialty',
   'm28:stat_read,m28:stat_prepare,m28:stat_manual_entry,m28:stat_correction,statistics:read,statistics:detail,programmes:statistics:read,ops:statistics_read,pharmacy.statistics_read,m02:statistics_read,m16:statistics_read,m17:statistics_read'),
  ('STATISTICS_APPROVER','OPERATIONS','Statistics approver (checks the prepared figures)','Approbateur des statistiques (vérifie les chiffres préparés)',
   'analytics,clinical,operations,pharmacy,scheduling,referrals,programmes,specialty',
   'm28:stat_read,m28:stat_approve,m28:stat_manual_review,statistics:read,programmes:statistics:read,ops:statistics_read,pharmacy.statistics_read,m02:statistics_read,m16:statistics_read,m17:statistics_read'),
  ('STATISTICS_SUBMITTER','OPERATIONS','Statistics submitter (sends approved reports, keeps the templates)','Responsable de la transmission des statistiques (envoie les rapports approuvés, gère les modèles)',
   'analytics',
   'm28:stat_read,m28:stat_submit,m28:stat_reopen,m28:stat_template_manage'))
 SELECT jsonb_agg(to_jsonb(s)) INTO v_all FROM s;
 INSERT INTO medicuria_identity.permission_catalog(cell_id,permission)
  SELECT DISTINCT p_cell,x.p FROM jsonb_array_elements(v_all) e CROSS JOIN LATERAL unnest(string_to_array(e->>'permissions',',')) x(p)
  ON CONFLICT(cell_id,permission) DO NOTHING;
 INSERT INTO medicuria_identity.role_profiles(cell_id,facility_id,profile_code,category,name_en,name_fr,audiences,permissions,updated_by)
  SELECT p_cell,p_fac,e->>'code',e->>'category',e->>'en',e->>'fr',string_to_array(e->>'audiences',','),string_to_array(e->>'permissions',','),p_admin
  FROM jsonb_array_elements(v_all) e ON CONFLICT(cell_id,facility_id,profile_code) DO NOTHING;
 GET DIAGNOSTICS v_added=ROW_COUNT;
 IF v_added>0 THEN PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILES_INSTALLED',NULL,p_fac,p_admin,p_admin); END IF;
 RETURN v_added;
END $$;

ALTER FUNCTION medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid) SECURITY DEFINER;
REVOKE ALL ON FUNCTION medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid) TO medicuria_identity_admin_runtime;
COMMIT;
