-- Staff sign-in, sign-out and refused sign-in for the audit log. Read-only; applied by a database administrator, safe to apply again.
-- The view carries who, what and when. The free-text reason and the staff ID stay in the sign-in database: the relay's login cannot read the reason,
-- and it reads the staff ID only to find the person's reference.
-- Sign-in belongs to the installation, so a record gets the facility the relay names.
BEGIN;
SET LOCAL lock_timeout='10s';
GRANT USAGE ON SCHEMA medicuria_signin TO medicuria_audit_relay_reader;
GRANT SELECT(event_id,cell_id,staff_id,kind,method,actor_id,occurred_at) ON medicuria_signin.audit TO medicuria_audit_relay_reader;
GRANT SELECT(cell_id,staff_id,user_ref) ON medicuria_signin.credentials TO medicuria_audit_relay_reader;
DROP POLICY IF EXISTS m34_relay_read ON medicuria_signin.audit;
CREATE POLICY m34_relay_read ON medicuria_signin.audit FOR SELECT TO medicuria_audit_relay_reader
 USING (cell_id=NULLIF(current_setting('medicuria.signin_cell',true),'')::uuid);
DROP POLICY IF EXISTS m34_relay_read ON medicuria_signin.credentials;
CREATE POLICY m34_relay_read ON medicuria_signin.credentials FOR SELECT TO medicuria_audit_relay_reader
 USING (cell_id=NULLIF(current_setting('medicuria.signin_cell',true),'')::uuid);
-- actor_id: the person who did it. Without a recorded one it is the owner of the staff ID for that person's own steps, a fixed "nobody holds this staff
-- ID" reference when no account matches, and the sign-in service itself for the steps only an administrator or the service takes.
CREATE OR REPLACE VIEW medicuria_signin.audit_log_feed WITH (security_invoker=true) AS
 SELECT a.event_id,a.cell_id,NULLIF(current_setting('medicuria.facility',true),'')::uuid AS facility_id,a.kind::text AS action,a.method::text AS method,
  COALESCE(a.actor_id,CASE WHEN a.kind IN('ACCOUNT_CREATED','ACCOUNT_LOCKED','ACCOUNT_UNLOCKED','PIN_RESET','RECOVERY_CODE_ISSUED','ONE_TIME_PASSWORD_ISSUED',
    'SESSIONS_ENDED','SETTINGS_CHANGED','SETTINGS_PROPOSED','SETTINGS_REFUSED','PASSWORD_ONLY_CHANGED','DEVICE_BLOCKED','DEVICE_UNBLOCKED')
    THEN '4d333300-0000-4000-8000-000000000002'::uuid ELSE COALESCE(c.user_ref,'4d333300-0000-4000-8000-000000000001'::uuid) END) AS actor_id,
  CASE WHEN a.actor_id IS DISTINCT FROM c.user_ref THEN c.user_ref END AS subject_ref,
  CASE WHEN a.kind LIKE '%\_DENIED' OR a.kind IN('SIGNIN_LOCKED','ACCOUNT_STATUS_REFUSED','DEVICE_BLOCKED_REFUSED','ONE_TIME_PASSWORD_EXPIRED') THEN 'DENIED' ELSE 'SUCCESS' END AS outcome,
  a.occurred_at
 FROM medicuria_signin.audit a LEFT JOIN medicuria_signin.credentials c ON c.cell_id=a.cell_id AND c.staff_id=a.staff_id;
ALTER VIEW medicuria_signin.audit_log_feed OWNER TO medicuria_signin_owner;
REVOKE ALL ON medicuria_signin.audit_log_feed FROM PUBLIC;
GRANT SELECT ON medicuria_signin.audit_log_feed TO medicuria_audit_relay_reader;
COMMIT;
