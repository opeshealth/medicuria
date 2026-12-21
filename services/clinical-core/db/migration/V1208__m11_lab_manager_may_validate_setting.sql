-- MEDICURIA V1208 - M11 laboratory: may the laboratory manager job validate and release results (setting m08.manager.mayValidate).
-- Owner decision of 21 December 2026: critical decisions are no longer hardcoded. The laboratory manager holds the technician and validator roles
-- (job-accounts.catalog); this hospital choice lets an administrator stop the manager from validating or releasing. Default ON, as drawn.
-- Additive: one new column with the drawn default; no row is changed. lab_settings_versions already has table-wide SELECT and INSERT for the
-- runtime role (R512), so the new column needs no grant and no new row policy.
-- This only ever narrows: the qualified verifier (LAB_RESULT_VERIFIER) and "never validate a result you entered" (V092) stay enforced by the database.
BEGIN;
ALTER TABLE lab_settings_versions ADD COLUMN manager_may_validate boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN lab_settings_versions.manager_may_validate IS 'm08.manager.mayValidate: false = the laboratory manager job (maker and checker of laboratory settings) may not validate or release results';
COMMIT;
