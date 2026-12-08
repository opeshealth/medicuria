-- MEDICURIA integrated health programmes: one more approved code list, POSITIVE_RESULT, for the hospital statistician.
-- POSITIVE_RESULT: the laboratory interpretation codes (as relayed by M11 on MAL-F-P04) that the hospital counts as a positive malaria test.
-- It ships empty and goes through the same two-person approval as every other list; until a list is ACTIVE the positive count and the positivity
-- rate are reported as needing a hospital definition, never as zero. Constraint only: no row is written, changed or removed.
BEGIN;
ALTER TABLE medicuria_programmes.code_lists DROP CONSTRAINT code_lists_purpose_check;
ALTER TABLE medicuria_programmes.code_lists ADD CONSTRAINT code_lists_purpose_check
 CHECK(purpose IN('TEST','PRODUCT','COMMODITY','SHA_CROSSWALK','TEST_SYSTEM','ORGANISM_MAP','POSITIVE_RESULT'));
COMMIT;
