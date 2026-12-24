-- MEDICURIA M33 -- by when an emergency access is reviewed, in a hospital that has no review shifts written down.
-- ADDITIVE; requires break_glass_v1.sql. Re-appliable. A staffed review shift still gives the deadline; without one it is this number of hours
-- after the access ended (its end time, or the moment it was withdrawn). Default 24 hours, a hospital setting (m33.emergencyAccess.reviewHours).
-- no_review_shift_configured now says "no deadline can be given", which no longer happens once this file is applied.
BEGIN;
CREATE TABLE IF NOT EXISTS medicuria_identity.bg_review_delays(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 review_hours integer NOT NULL DEFAULT 24 CHECK(review_hours BETWEEN 1 AND 720),
 PRIMARY KEY(cell_id,facility_id));
REVOKE ALL ON medicuria_identity.bg_review_delays FROM PUBLIC;
GRANT SELECT ON medicuria_identity.bg_review_delays TO medicuria_identity_break_glass_runtime;
ALTER TABLE medicuria_identity.bg_review_delays ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_identity.bg_review_delays FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS m33_bg_cell_scope ON medicuria_identity.bg_review_delays;
CREATE POLICY m33_bg_cell_scope ON medicuria_identity.bg_review_delays USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid);
CREATE OR REPLACE VIEW medicuria_identity.break_glass_review_queue WITH (security_invoker=true) AS
 SELECT g.cell_id,g.facility_id,g.grant_id,g.actor_id,g.permissions,g.resource_ref,g.reason,g.granted_at,g.expires_at,
  g.revoked_at,g.review_status,g.reviewed_by,g.reviewed_at,g.review_note,d.due AS review_deadline,
  (g.review_status='PENDING' AND (g.revoked_at IS NOT NULL OR g.expires_at<=clock_timestamp())
    AND (d.due IS NULL OR d.due<=clock_timestamp())) AS overdue,
  (d.due IS NULL) AS no_review_shift_configured,
  (g.revoked_at IS NULL AND g.expires_at>clock_timestamp()) AS currently_active
 FROM medicuria_identity.break_glass_grants g
 LEFT JOIN LATERAL (SELECT x.shift_until FROM medicuria_identity.bg_review_shifts x
   WHERE x.cell_id=g.cell_id AND x.facility_id=g.facility_id AND x.staffed AND x.shift_from>g.granted_at
   ORDER BY x.shift_from LIMIT 1) s ON true
 CROSS JOIN LATERAL (SELECT COALESCE(s.shift_until,LEAST(g.expires_at,g.revoked_at)
   +make_interval(hours=>COALESCE((SELECT y.review_hours FROM medicuria_identity.bg_review_delays y WHERE y.cell_id=g.cell_id AND y.facility_id=g.facility_id),24))) AS due) d;
COMMIT;
