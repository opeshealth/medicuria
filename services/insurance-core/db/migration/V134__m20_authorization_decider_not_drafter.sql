-- M20 (additive): the payer's decision on a prior authorization is recorded by someone who neither drafted nor submitted the request.
-- V130 already keeps the decider apart from the submitter; this adds the drafter. NOT VALID: rows decided before this version are left
-- as they are (nothing is rewritten), every new or changed row is checked.
BEGIN;
ALTER TABLE medicuria_insurance.authorizations
 ADD CONSTRAINT m20_auth_decider_not_drafter CHECK(decided_by IS NULL OR decided_by<>created_by) NOT VALID;
COMMIT;
