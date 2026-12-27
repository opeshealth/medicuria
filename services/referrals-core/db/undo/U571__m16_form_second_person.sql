-- Undo of V571. Run by a person, only after the earlier referrals-core runs again. Only the stamps are lost; every step stays.
-- The migrator's list still names V571 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_m16_register_step_second_stamp ON medicuria_referral.register_steps;
DROP FUNCTION medicuria_referral.register_step_second_stamp();
ALTER TABLE medicuria_referral.register_steps DROP CONSTRAINT register_steps_form_independent,DROP COLUMN form_second_person;
COMMIT;
