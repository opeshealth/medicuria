-- Row security for staff sign-in (independent review 2026-12-09: the sign-in tables had none).
-- Every row belongs to one cell. A session sees and writes only the cell named in medicuria.signin_cell, which the service
-- sets on each connection it opens. A session that has not named a cell sees nothing. FORCE applies this to the table owner too.
BEGIN;
ALTER TABLE medicuria_signin.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_history FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.credentials FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.audit FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.settings
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE POLICY signin_cell ON medicuria_signin.settings_history
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE POLICY signin_cell ON medicuria_signin.credentials
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE POLICY signin_cell ON medicuria_signin.audit
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
COMMIT;
