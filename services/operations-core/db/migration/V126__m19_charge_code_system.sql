-- MEDICURIA M19 - V126: optional code system of a charge code, needed so that the insurance module (M20) can copy itemised
-- charges. Nothing is seeded: the column is NULL until a facility configures it through maker-checker, and the M20 charge
-- feed fails closed ("code_system_not_configured") for any charge whose code has none. Existing ACTIVE rows are untouched
-- (the config guard freezes the new column like every other content column once a row leaves DRAFT). Additive only.
BEGIN;
ALTER TABLE medicuria_operations.m19_charge_codes ADD COLUMN code_system varchar(60)
 CHECK(code_system IS NULL OR code_system ~ '^[A-Za-z0-9_.:/-]{1,60}$');
COMMIT;
