-- MEDICURIA V1671 (M06) - a published critical limit for a vital sign is put in force by two people.
-- The page of the measurement rules now offers the limits of a published triage sheet (StandardVitalLimits). Nobody of the hospital typed them, so the
-- person who sends one never approves it, whatever the rule observation.policy_second_person says. Limits the hospital enters itself keep that rule (V1220).
-- No limit is inserted and no stored row changes. NOT VALID: rows written before are left as they are. Grants: none needed. Undo: U1671.
BEGIN;
ALTER TABLE observation_policy_versions ADD CONSTRAINT observation_policy_standard_two_people
 CHECK (status <> 'ACTIVE' OR source_ref NOT LIKE 'Standard value:%' OR reviewed_by IS DISTINCT FROM proposed_by) NOT VALID;
COMMIT;
