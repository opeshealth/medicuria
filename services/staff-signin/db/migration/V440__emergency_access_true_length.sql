-- The length of an emergency access on the settings page now rules the access itself (services/identity/db/administration_settings_v1.sql).
-- Until now every access lasted 30 minutes while the page showed 60. A hospital that never approved another value keeps what it really has: 30.
-- A value that two people approved on the page stays, and takes effect.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings ALTER COLUMN emergency_access_minutes SET DEFAULT 30;
-- Row security also binds the owner, who names no hospital here, so it is lifted for this one statement only.
ALTER TABLE medicuria_signin.admin_settings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_proposals NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_decisions NO FORCE ROW LEVEL SECURITY;
UPDATE medicuria_signin.admin_settings a SET emergency_access_minutes=30 WHERE a.emergency_access_minutes=60 AND NOT EXISTS(
 SELECT 1 FROM medicuria_signin.settings_proposals p JOIN medicuria_signin.settings_decisions d ON d.proposal_id=p.proposal_id
 WHERE p.cell_id=a.cell_id AND d.approved AND p.changes ? 'ema');
ALTER TABLE medicuria_signin.settings_decisions FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_proposals FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.admin_settings FORCE ROW LEVEL SECURITY;
COMMIT;
