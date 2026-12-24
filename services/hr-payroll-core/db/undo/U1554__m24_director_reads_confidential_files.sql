-- Undo of V1554: a confidential staff file is again read only in a session with medicuria.hr_conf. No data changes.
BEGIN;
ALTER POLICY hr_confidential_staff ON medicuria_hr.staff
 USING (classification='STANDARD' OR current_setting('medicuria.hr_conf',true)='on');
COMMIT;
