-- MEDICURIA m20 V561 (authority migration: no table, column or row is changed) - the row-security policies of the register tables made in
-- V537-V540 name their role. They were created without a TO clause, so they applied to PUBLIC. Each is now limited to the one role granted on
-- its table, medicuria_insurance_runtime. USING and WITH CHECK are not touched, so the runtime sees and writes exactly the rows it did before.
-- ALTER POLICY replaces the role list with the same list each time. Safe to apply again.
BEGIN;
ALTER POLICY scope ON medicuria_insurance.register_cases TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.register_steps TO medicuria_insurance_runtime;
ALTER POLICY read_all ON medicuria_insurance.register_screens TO medicuria_insurance_runtime;
ALTER POLICY read_all ON medicuria_insurance.register_transitions TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.register_setting_changes TO medicuria_insurance_runtime;
ALTER POLICY scope ON medicuria_insurance.register_reminders TO medicuria_insurance_runtime;
COMMIT;
