-- MEDICURIA integrated health programmes: two more approved code lists for the M11 laboratory relay (MAL-F-P04).
-- TEST_SYSTEM: testCode|system|version, the code system and version that each approved malaria test code belongs to.
-- ORGANISM_MAP: analyteCode|organismCode, what an M11 analyte means as an organism (parasite species or antigen).
-- The relay sends nothing it cannot map from an ACTIVE list; both ship empty and need a second person, like every other list.
BEGIN;
ALTER TABLE medicuria_programmes.code_lists DROP CONSTRAINT code_lists_purpose_check;
ALTER TABLE medicuria_programmes.code_lists ADD CONSTRAINT code_lists_purpose_check
 CHECK(purpose IN('TEST','PRODUCT','COMMODITY','SHA_CROSSWALK','TEST_SYSTEM','ORGANISM_MAP'));
COMMIT;
