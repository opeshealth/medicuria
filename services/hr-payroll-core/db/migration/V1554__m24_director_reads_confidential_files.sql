-- M24 V1554: the hospital director reads every staff file, also one classified confidential (owner, 24 December 2026). Until now such a file, and
-- every request, leave or pay question of that person, was missing from the director's lists without a word.
-- The service switches medicuria.hr_private_files on for a reader who holds m24:staff_private_read and is not Human Resources (their own hospital
-- setting still applies). Occupational health entries keep their own rule (V530): only medicuria.hr_conf opens them.
BEGIN;
ALTER POLICY hr_confidential_staff ON medicuria_hr.staff
 USING (classification='STANDARD' OR current_setting('medicuria.hr_conf',true)='on' OR current_setting('medicuria.hr_private_files',true)='on');
COMMIT;
