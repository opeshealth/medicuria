-- Apply after m33_screens_v1.sql and staff_sessions_v1.sql as the existing M33 table owner.
-- The administration UI receives independent one-way references, never ticket digests or ciphertext.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT FROM pg_roles r JOIN pg_class c ON c.relowner=r.oid
   WHERE c.oid='medicuria_identity.staff_session_registry'::regclass AND r.rolname=current_user
     AND NOT r.rolsuper AND NOT r.rolbypassrls AND NOT r.rolcanlogin
     AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolreplication) THEN
  RAISE EXCEPTION 'restricted M33 session registry owner required';
 END IF;
END $guard$;

ALTER TABLE medicuria_identity.staff_session_registry ADD COLUMN IF NOT EXISTS signed_out_at timestamptz;
-- The screens role can list registry rows only under an active session administration assignment.
DROP POLICY IF EXISTS m33_session_administration_scope ON medicuria_identity.staff_session_registry;
CREATE POLICY m33_session_administration_scope ON medicuria_identity.staff_session_registry
 AS RESTRICTIVE FOR SELECT TO medicuria_identity_m33_screens_runtime
 USING (facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid AND EXISTS(
   SELECT FROM medicuria_identity.m33_authorities a
   WHERE a.cell_id=staff_session_registry.cell_id AND a.facility_id=staff_session_registry.facility_id
    AND a.admin_id=NULLIF(current_setting('medicuria.actor',true),'')::uuid
    AND a.active AND a.can_revoke_session AND a.valid_until>clock_timestamp()));

CREATE OR REPLACE FUNCTION medicuria_identity.m33_p03_ref(p_digest text)
RETURNS uuid LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog AS $$
 SELECT (substr(h,1,12)||'8'||substr(h,14,3)||'8'||substr(h,18,15))::uuid
 FROM (SELECT encode(sha256(convert_to('M33-P03-SESSION|'||p_digest,'UTF8')),'hex') AS h) hashed
 WHERE p_digest ~ '^[0-9a-f]{64}$'
$$;
REVOKE ALL ON FUNCTION medicuria_identity.m33_p03_ref(text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION medicuria_identity.m33_register_p03(p_digest text,p_cell uuid,p_fac uuid,p_actor uuid,p_exp timestamptz)
RETURNS boolean LANGUAGE plpgsql VOLATILE STRICT SECURITY DEFINER SET search_path=pg_catalog
 AS $$
DECLARE ref uuid:=medicuria_identity.m33_p03_ref(p_digest); issued timestamptz:=clock_timestamp();
 prior_cell text:=current_setting('medicuria.cell',true); accepted boolean;
BEGIN
 IF ref IS NULL OR p_exp<=issued OR p_exp>issued+interval '10 minutes' THEN RETURN false; END IF;
 PERFORM set_config('medicuria.cell',p_cell::text,true);
 INSERT INTO medicuria_identity.staff_session_registry(session_ref,cell_id,facility_id,actor_id,authenticator,
  created_at,last_activity_at,expires_at) VALUES(ref,p_cell,p_fac,p_actor,'P03_OIDC',issued,issued,p_exp)
  ON CONFLICT(session_ref) DO NOTHING;
 accepted:=FOUND;
 PERFORM set_config('medicuria.cell',COALESCE(prior_cell,''),true);
 RETURN accepted;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.m33_active_p03(p_digest text,p_cell uuid,p_fac uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE STRICT SECURITY DEFINER SET search_path=pg_catalog
 AS $$
DECLARE prior_cell text:=current_setting('medicuria.cell',true); accepted boolean;
BEGIN
 PERFORM set_config('medicuria.cell',p_cell::text,true);
 accepted:=EXISTS(SELECT FROM medicuria_identity.staff_session_registry
  WHERE session_ref=medicuria_identity.m33_p03_ref(p_digest) AND cell_id=p_cell AND facility_id=p_fac
    AND authenticator='P03_OIDC' AND signed_out_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp());
 PERFORM set_config('medicuria.cell',COALESCE(prior_cell,''),true);
 RETURN accepted;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.m33_signout_p03(p_digest text,p_cell uuid,p_fac uuid)
RETURNS boolean LANGUAGE plpgsql VOLATILE STRICT SECURITY DEFINER SET search_path=pg_catalog
 AS $$
DECLARE prior_cell text:=current_setting('medicuria.cell',true); accepted boolean;
BEGIN
 PERFORM set_config('medicuria.cell',p_cell::text,true);
 UPDATE medicuria_identity.staff_session_registry SET signed_out_at=clock_timestamp()
 WHERE session_ref=medicuria_identity.m33_p03_ref(p_digest) AND cell_id=p_cell AND facility_id=p_fac
   AND authenticator='P03_OIDC' AND signed_out_at IS NULL AND revoked_at IS NULL;
 accepted:=FOUND;
 PERFORM set_config('medicuria.cell',COALESCE(prior_cell,''),true);
 RETURN accepted;
END $$;

CREATE OR REPLACE FUNCTION medicuria_identity.staff_session_usable(p_cell uuid,p_fac uuid,p_session uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT EXISTS(SELECT FROM medicuria_identity.staff_session_registry
  WHERE session_ref=p_session AND cell_id=p_cell AND facility_id=p_fac AND revoked_at IS NULL
    AND signed_out_at IS NULL AND expires_at>clock_timestamp())
$$;

DO $acl$
DECLARE sig text;
BEGIN
 FOREACH sig IN ARRAY ARRAY['m33_register_p03(text,uuid,uuid,uuid,timestamptz)',
  'm33_active_p03(text,uuid,uuid)','m33_signout_p03(text,uuid,uuid)'] LOOP
  EXECUTE format('REVOKE ALL ON FUNCTION medicuria_identity.%s FROM PUBLIC',sig);
  EXECUTE format('GRANT EXECUTE ON FUNCTION medicuria_identity.%s TO medicuria_staff_session_runtime',sig);
 END LOOP;
END $acl$;
COMMIT;
