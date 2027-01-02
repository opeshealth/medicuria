-- Undo of V1671. Rows stay; the service refuses the same person by itself.
BEGIN;
ALTER TABLE observation_policy_versions DROP CONSTRAINT IF EXISTS observation_policy_standard_two_people;
COMMIT;
