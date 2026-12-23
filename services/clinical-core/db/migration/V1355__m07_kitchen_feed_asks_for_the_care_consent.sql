-- MEDICURIA V1355 - M07/M26: the allergy feed to the kitchen asks for the consent for care that the registration desk records (CARE, CARE_TEAM).
-- The installation used a test recipient instead, for which no desk can record a consent, and an end date 45 days after installation, after which the
-- kitchen would silently hear of no new allergy. Only rows that still carry that test recipient change. The worker compares this row with its own
-- settings, so init/care-consent-link.sh and the new compose value go with it; until all three agree it sends nothing and says so.
-- Rollback: put the old recipient back in the row, the policy file and the compose value together.
BEGIN;
UPDATE m07_nutrition_delivery.bindings SET consent_recipient='CARE_TEAM',authorized_until=greatest(authorized_until,clock_timestamp()+interval '20 years')
 WHERE consent_recipient='SYNTHETIC_CARE_TEAM';
COMMIT;
