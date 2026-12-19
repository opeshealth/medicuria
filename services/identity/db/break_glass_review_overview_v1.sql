-- MEDICURIA M33 -- read-only emergency-access overview for the hospital director (director "Emergency access" card).
-- ADDITIVE; requires break_glass_v1.sql. Re-appliable.
-- bg_authorities.can_view_overview: a new authority flag, off by default, given by the access administrator (commissioning) to the
-- people who may SEE every emergency access and its review status without being reviewers (hospital director, acting director).
-- It grants no review, revoke or request power.
-- read_break_glass_overview(): the facility's emergency accesses, newest first, with review status, deadline and overdue flag.
-- Scope: medicuria.cell/medicuria.facility must match the parameters (bg_assert_scope) and FORCE RLS still applies.
-- Authority: active, unexpired can_view_overview OR can_review for the reader (fail closed).
-- Redaction: people are returned as 8-character prefixes; the free-text reason and review note are never returned, only whether
-- a reason exists. The overview is read through the identity deployable (staff-signin GET /internal/emergency-access-overview).
BEGIN;
ALTER TABLE medicuria_identity.bg_authorities ADD COLUMN IF NOT EXISTS can_view_overview boolean NOT NULL DEFAULT false;

-- The role medicuria_identity_bg_overview_reader is created beforehand by the installer (identity-init.sh / commissioning), like the other runtime roles.
CREATE OR REPLACE FUNCTION medicuria_identity.read_break_glass_overview(p_cell uuid,p_fac uuid,p_reader uuid,p_limit integer DEFAULT 100)
RETURNS TABLE(grant_id uuid,actor_ref text,permissions text[],resource_ref text,granted_at timestamptz,expires_at timestamptz,
 revoked_at timestamptz,currently_active boolean,review_status text,reviewer_ref text,reviewed_at timestamptz,
 review_deadline timestamptz,overdue boolean,no_review_shift_configured boolean)
LANGUAGE plpgsql STABLE AS $$
BEGIN
 PERFORM medicuria_identity.bg_assert_scope(p_cell,p_fac);
 IF NOT EXISTS(SELECT 1 FROM medicuria_identity.bg_authorities a
   WHERE a.cell_id=p_cell AND a.facility_id=p_fac AND a.actor_id=p_reader AND a.active AND a.valid_until>clock_timestamp()
    AND (a.can_view_overview OR a.can_review)) THEN
  RAISE EXCEPTION 'AUTHORITY_DENIED:OVERVIEW' USING ERRCODE='42501';
 END IF;
 IF p_limit IS NULL OR p_limit<1 OR p_limit>500 THEN RAISE EXCEPTION 'INVALID_LIMIT' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 SELECT q.grant_id,left(q.actor_id::text,8),q.permissions,q.resource_ref::text,q.granted_at,q.expires_at,q.revoked_at,q.currently_active,
  q.review_status::text,left(q.reviewed_by::text,8),q.reviewed_at,q.review_deadline,q.overdue,q.no_review_shift_configured
 FROM medicuria_identity.break_glass_review_queue q
 WHERE q.cell_id=p_cell AND q.facility_id=p_fac
 ORDER BY q.granted_at DESC LIMIT p_limit;
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.read_break_glass_overview(uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_bg_overview_reader;
GRANT EXECUTE ON FUNCTION medicuria_identity.read_break_glass_overview(uuid,uuid,uuid,integer)
 TO medicuria_identity_bg_overview_reader, medicuria_identity_break_glass_runtime;
ALTER FUNCTION medicuria_identity.read_break_glass_overview(uuid,uuid,uuid,integer) SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity;
COMMIT;
