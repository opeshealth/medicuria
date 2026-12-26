-- MEDICURIA M20 V1300 (additive): two repairs for a hospital with one insurance officer.
-- 1. "A second person approves claims" becomes its own setting (claim_second_person_required). A hospital that never decided starts without it,
--    so one officer can prepare, check and approve a claim. A hospital that already decided register_single_person_allowed keeps that decision.
--    Only "Approve for sending" (claims, a1) follows it: the write-off of an appeal and the answer to one's own request stay as they were.
--    A step a person took on their own work is marked by the database itself (self_approved), so it can always be told apart.
-- 2. Chasing the payer records no answer, so it is the work of whoever asks the payer (m20:auth_request); the finance manager may still do it.
-- Apply before the insurance service of the same release. Until that service runs, the finance manager cannot chase; nothing else changes.
BEGIN;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));

-- Worked out by the database from the row itself; nobody can write it.
ALTER TABLE medicuria_insurance.register_steps ADD COLUMN self_approved boolean
 GENERATED ALWAYS AS (second_person AND (actor_id=case_creator OR actor_id=previous_actor)) STORED;

-- The migration owner may be a non-superuser: FORCE row-level security would hide the row below. It is lifted for the owner inside this
-- transaction only and restored before COMMIT (as V144 of operations-core).
ALTER TABLE medicuria_insurance.register_transitions NO FORCE ROW LEVEL SECURITY;
DO $c$ DECLARE n int;BEGIN
 UPDATE medicuria_insurance.register_transitions SET permission='m20:auth_request' WHERE screen='tracking' AND step='a0' AND from_status='PROGRESS';
 GET DIAGNOSTICS n=ROW_COUNT;
 IF n<>1 THEN RAISE EXCEPTION 'V1300: the chase step was not found';END IF;
END $c$;
ALTER TABLE medicuria_insurance.register_transitions FORCE ROW LEVEL SECURITY;
COMMIT;
