-- MEDICURIA M33 additive: standard hospital role profiles. Apply after workforce_grant_admin_v1.sql
-- as the same non-superuser owner role.
-- A profile is a named set of permissions for one hospital duty (NIST RBAC, INCITS 359: role, least privilege,
-- separation of duty). It grants nothing: the requester picks a profile, the request still carries the plain
-- permissions, and a different approver decides. The patient scope of a clinical grant stays a separate decision.
-- Administrators get no clinical access: an ADMINISTRATION profile can hold only m33, m34, m35, m38 and m40 permissions,
-- and the database refuses anything else.
-- Profiles belong to one facility. An administrator with approval authority adds the standard ones and edits them on M33-S03.
-- The requester then needs a second person to approve the permissions, so an edit alone gives nobody access.
-- Nothing is installed by this script.
BEGIN;
DO $g$ BEGIN
 IF to_regprocedure('medicuria_identity.revoke_workforce_grant(uuid,uuid,uuid,uuid)') IS NULL THEN
  RAISE EXCEPTION 'apply workforce_grant_admin_v1.sql first';
 END IF;
END $g$;
CREATE TABLE IF NOT EXISTS medicuria_identity.role_profiles(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 profile_code varchar(48) NOT NULL CHECK(profile_code ~ '^[A-Z][A-Z0-9_]{2,47}$'),
 category varchar(16) NOT NULL CHECK(category IN('CLINICAL','OPERATIONS','ADMINISTRATION')),
 name_en varchar(120) NOT NULL CHECK(btrim(name_en)<>''),
 name_fr varchar(120) NOT NULL CHECK(btrim(name_fr)<>''),
 audiences text[] NOT NULL CHECK(array_length(audiences,1) BETWEEN 1 AND 8
  AND audiences <@ ARRAY['clinical','operations','pharmacy','nutrition','audit','integration','offline','reliability']),
 permissions text[] NOT NULL CHECK(array_length(permissions,1) BETWEEN 1 AND 128),
 active boolean NOT NULL DEFAULT true,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1), updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,profile_code),
 CONSTRAINT administration_has_no_clinical_access CHECK(category<>'ADMINISTRATION'
  OR (array_to_string(permissions,',') ~ '^m(33|34|35|38|40):[a-z_]+(,m(33|34|35|38|40):[a-z_]+)*$'
   AND NOT audiences && ARRAY['clinical','pharmacy','nutrition'])));

-- Every permission of a profile must be in the catalog of the cell, otherwise no request made from it could be submitted.
CREATE OR REPLACE FUNCTION medicuria_identity.role_profile_known_permissions() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM unnest(NEW.permissions) x(p) WHERE x.p IS NULL OR NOT EXISTS(
   SELECT 1 FROM medicuria_identity.permission_catalog c WHERE c.cell_id=NEW.cell_id AND c.permission=x.p))
  OR (SELECT count(DISTINCT p)<>count(*) FROM unnest(NEW.permissions) x(p)) THEN
  RAISE EXCEPTION 'UNKNOWN_PERMISSION' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS role_profiles_known_permissions ON medicuria_identity.role_profiles;
CREATE TRIGGER role_profiles_known_permissions BEFORE INSERT OR UPDATE ON medicuria_identity.role_profiles
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.role_profile_known_permissions();
-- Every version of every profile stays readable: who saved what, and when.
CREATE TABLE IF NOT EXISTS medicuria_identity.role_profile_versions(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, profile_code varchar(48) NOT NULL, version bigint NOT NULL,
 content jsonb NOT NULL, saved_by uuid NOT NULL, saved_at timestamptz NOT NULL,
 PRIMARY KEY(cell_id,facility_id,profile_code,version));
DROP TRIGGER IF EXISTS role_profile_versions_no_change ON medicuria_identity.role_profile_versions;
CREATE TRIGGER role_profile_versions_no_change BEFORE UPDATE OR DELETE OR TRUNCATE ON medicuria_identity.role_profile_versions
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.admin_audit_immutable();
CREATE OR REPLACE FUNCTION medicuria_identity.role_profile_keep_version() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
BEGIN
 INSERT INTO medicuria_identity.role_profile_versions VALUES(NEW.cell_id,NEW.facility_id,NEW.profile_code,NEW.version,to_jsonb(NEW),NEW.updated_by,NEW.updated_at);
 RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS role_profiles_keep_version ON medicuria_identity.role_profiles;
CREATE TRIGGER role_profiles_keep_version AFTER INSERT OR UPDATE ON medicuria_identity.role_profiles
 FOR EACH ROW EXECUTE FUNCTION medicuria_identity.role_profile_keep_version();
ALTER TABLE medicuria_identity.admin_audit DROP CONSTRAINT IF EXISTS admin_audit_kind_check;
ALTER TABLE medicuria_identity.admin_audit ADD CONSTRAINT admin_audit_kind_check
 CHECK(kind IN('GRANT_REQUESTED','GRANT_APPROVED','GRANT_REJECTED','GRANT_REVOKED','PROFILES_INSTALLED','PROFILE_SAVED'));
DROP TRIGGER IF EXISTS role_profiles_no_delete ON medicuria_identity.role_profiles;
CREATE TRIGGER role_profiles_no_delete BEFORE DELETE OR TRUNCATE ON medicuria_identity.role_profiles
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_identity.no_delete();

DO $policy$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['role_profiles','role_profile_versions'] LOOP
  EXECUTE format('REVOKE ALL ON medicuria_identity.%I FROM PUBLIC',tab);
  EXECUTE format('GRANT SELECT ON medicuria_identity.%I TO medicuria_identity_admin_runtime',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I ENABLE ROW LEVEL SECURITY',tab);
  EXECUTE format('ALTER TABLE medicuria_identity.%I FORCE ROW LEVEL SECURITY',tab);
  EXECUTE format('DROP POLICY IF EXISTS m33_facility_scope ON medicuria_identity.%I',tab);
  EXECUTE format('CREATE POLICY m33_facility_scope ON medicuria_identity.%I USING(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) WITH CHECK(cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',tab);
 END LOOP;
END $policy$;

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
   'm34:read,m34:search,m34:timeline'))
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

-- Creates (expected version 0) or changes one profile of the facility. Returns the new version.
CREATE OR REPLACE FUNCTION medicuria_identity.save_role_profile(p_cell uuid,p_fac uuid,p_admin uuid,p_code text,p_expected bigint,
 p_category text,p_en text,p_fr text,p_audiences text[],p_permissions text[],p_active boolean) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,medicuria_identity AS $$
DECLARE v_version bigint;
BEGIN
 PERFORM medicuria_identity.assert_scope(p_cell,p_fac);
 PERFORM medicuria_identity.assert_authority(p_cell,p_fac,p_admin,'APPROVE');
 IF p_expected=0 THEN
  INSERT INTO medicuria_identity.role_profiles(cell_id,facility_id,profile_code,category,name_en,name_fr,audiences,permissions,active,updated_by)
   VALUES(p_cell,p_fac,p_code,p_category,p_en,p_fr,p_audiences,p_permissions,p_active,p_admin)
   ON CONFLICT(cell_id,facility_id,profile_code) DO NOTHING RETURNING version INTO v_version;
 ELSE
  UPDATE medicuria_identity.role_profiles SET category=p_category,name_en=p_en,name_fr=p_fr,audiences=p_audiences,permissions=p_permissions,
   active=p_active,version=version+1,updated_by=p_admin,updated_at=clock_timestamp()
   WHERE cell_id=p_cell AND facility_id=p_fac AND profile_code=p_code AND version=p_expected RETURNING version INTO v_version;
 END IF;
 IF v_version IS NULL THEN RAISE EXCEPTION 'STALE_VERSION' USING ERRCODE='40001'; END IF;
 PERFORM medicuria_identity.append_admin_audit(p_cell,'PROFILE_SAVED',NULL,p_fac,p_admin,p_admin);
 RETURN v_version;
END $$;
ALTER FUNCTION medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid) SECURITY DEFINER;
ALTER FUNCTION medicuria_identity.save_role_profile(uuid,uuid,uuid,text,bigint,text,text,text,text[],text[],boolean) SECURITY DEFINER;
REVOKE ALL ON FUNCTION medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_identity.save_role_profile(uuid,uuid,uuid,text,bigint,text,text,text,text[],text[],boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.install_standard_role_profiles(uuid,uuid,uuid) TO medicuria_identity_admin_runtime;
GRANT EXECUTE ON FUNCTION medicuria_identity.save_role_profile(uuid,uuid,uuid,text,bigint,text,text,text,text[],text[],boolean) TO medicuria_identity_admin_runtime;
COMMIT;
