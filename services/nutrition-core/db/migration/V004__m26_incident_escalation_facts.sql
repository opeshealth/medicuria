-- Medicuria M26 V004 - an incident carries escalation facts only when somebody (or an automatic safety block) escalated it.
-- V001 escalation_atomic demanded escalated_at for every non-OPEN row, so resolving an OPEN incident had to invent one.
-- V003 is reserved by PR #505; the two files touch different tables and may be applied in either order.
-- Existing rows are NOT rewritten. A resolved row with escalated_at but no escalated_by/escalated_to_role was written by the earlier
-- resolve command: its escalated_at is not evidence of an escalation. escalation_facts_complete is therefore NOT VALID: PostgreSQL
-- enforces it for every new or changed row and leaves the stored ones alone. Do not VALIDATE it before those rows are reviewed by people.
BEGIN;
ALTER TABLE medicuria_nutrition.delivery_incidents
 DROP CONSTRAINT escalation_atomic,
 ADD CONSTRAINT escalated_has_time CHECK(status <> 'ESCALATED' OR escalated_at IS NOT NULL),
 ADD CONSTRAINT escalation_facts_complete CHECK(
  num_nonnulls(escalated_at,escalated_by,escalated_to_role) IN (0,3)
  AND (status <> 'OPEN' OR escalated_at IS NULL)) NOT VALID;
COMMENT ON COLUMN medicuria_nutrition.delivery_incidents.escalated_at IS
 'Time of a real escalation. In rows resolved before V004, a value without escalated_by and escalated_to_role is the resolution time, not an escalation.';
COMMIT;
