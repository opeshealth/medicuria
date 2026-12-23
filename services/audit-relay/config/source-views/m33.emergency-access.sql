-- Emergency access: opened, used, ended and reviewed for the audit log. Read-only; applied by a database administrator, safe to apply again.
-- The records are a hash chain without an id of their own: the id is taken from the record's own digest, so it never changes.
BEGIN;
SET LOCAL lock_timeout='10s';
GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_audit_relay_reader;
GRANT SELECT(cell_id,facility_id,kind,grant_id,actor_id,by_id,occurred_at,entry_hash) ON medicuria_identity.break_glass_audit TO medicuria_audit_relay_reader;
DROP POLICY IF EXISTS m34_relay_read ON medicuria_identity.break_glass_audit;
CREATE POLICY m34_relay_read ON medicuria_identity.break_glass_audit FOR SELECT TO medicuria_audit_relay_reader
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
CREATE OR REPLACE VIEW medicuria_identity.break_glass_log_feed WITH (security_invoker=true) AS
 SELECT substr(entry_hash,1,32)::uuid AS event_id,cell_id,facility_id,kind::text AS action,by_id AS actor_id,CASE WHEN actor_id<>by_id THEN actor_id END AS subject_ref,grant_id,occurred_at,entry_hash
 FROM medicuria_identity.break_glass_audit;
ALTER VIEW medicuria_identity.break_glass_log_feed OWNER TO medicuria_identity_owner;
REVOKE ALL ON medicuria_identity.break_glass_log_feed FROM PUBLIC;
GRANT SELECT ON medicuria_identity.break_glass_log_feed TO medicuria_audit_relay_reader;
COMMIT;
