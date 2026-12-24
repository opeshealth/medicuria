-- MEDICURIA M33 -- see-only rights for the privacy and audit officer: "Access reviews" and "Sessions and devices signed in".
-- ADDITIVE; requires workforce_grant_admin_v1.sql, m33_screens_v1.sql, m33_p03_session_registry_v1.sql. Re-appliable.
-- The drawing (docs/drawings/15-administration-it.html) puts both pages in this officer's menu, with every step left to the administrator and
-- the director. Two new flags, off by default, given at commissioning like the others:
--   admin_authorities.can_view_grants    may read who holds which access and the history of changes;
--   m33_authorities.can_view_sessions    may read where each account is signed in.
-- The system administrator's menu has "Emergency access" the same way (requires break_glass_v1.sql):
--   bg_authorities.can_view_queue        may read the emergency accesses and their review state, nothing else.
-- None of them requests, approves or removes an access, or ends a session: assert_authority, m33s_authority and bg_assert_authority do not know them.
BEGIN;
ALTER TABLE medicuria_identity.admin_authorities ADD COLUMN IF NOT EXISTS can_view_grants boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_identity.m33_authorities ADD COLUMN IF NOT EXISTS can_view_sessions boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_identity.bg_authorities ADD COLUMN IF NOT EXISTS can_view_queue boolean NOT NULL DEFAULT false;

-- The list of sessions stays closed to everyone without an active row: the same rule as before, with the see-only flag added.
DROP POLICY IF EXISTS m33_session_administration_scope ON medicuria_identity.staff_session_registry;
CREATE POLICY m33_session_administration_scope ON medicuria_identity.staff_session_registry
 AS RESTRICTIVE FOR SELECT TO medicuria_identity_m33_screens_runtime
 USING (facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid AND EXISTS(
   SELECT FROM medicuria_identity.m33_authorities a
   WHERE a.cell_id=staff_session_registry.cell_id AND a.facility_id=staff_session_registry.facility_id
    AND a.admin_id=NULLIF(current_setting('medicuria.actor',true),'')::uuid
    AND a.active AND (a.can_revoke_session OR a.can_view_sessions) AND a.valid_until>clock_timestamp()));
COMMIT;
