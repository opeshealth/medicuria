-- MEDICURIA m16 V561 (authority migration: no table, column or row is changed) - the row-security policies of the register tables made in
-- V500-V503 name their role. They were created without a TO clause, so they applied to PUBLIC. Each is now limited to the one role granted on
-- its table, medicuria_referral_runtime. USING and WITH CHECK are not touched, so the runtime sees and writes exactly the rows it did before.
-- ALTER POLICY replaces the role list with the same list each time. Safe to apply again.
BEGIN;
ALTER POLICY scope ON medicuria_referral.register_cases TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.register_steps TO medicuria_referral_runtime;
ALTER POLICY read_all ON medicuria_referral.register_screens TO medicuria_referral_runtime;
ALTER POLICY read_all ON medicuria_referral.register_transitions TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.register_setting_changes TO medicuria_referral_runtime;
ALTER POLICY scope ON medicuria_referral.register_reminders TO medicuria_referral_runtime;
COMMIT;
