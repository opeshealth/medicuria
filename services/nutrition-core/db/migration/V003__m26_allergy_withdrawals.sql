-- Existing snapshots remain verified LISTED or NO_KNOWN according to the original invariant.
-- Keep a versioned row on withdrawal so delayed messages cannot restore an older assessment.
BEGIN;
ALTER TABLE medicuria_nutrition.allergy_snapshots
 ADD COLUMN withdrawal_state text,
 DROP CONSTRAINT nka_matches_list,
 ADD CONSTRAINT allergy_assessment_matches_codes CHECK (
   CASE WHEN withdrawal_state IS NULL THEN no_known_allergies = (cardinality(allergen_codes) = 0)
        ELSE withdrawal_state IN ('UNKNOWN','WITHDRAWN') AND NOT no_known_allergies AND cardinality(allergen_codes) = 0 END
 );
ALTER TABLE medicuria_nutrition.consumed_events ADD COLUMN allergy_fingerprint text
 CHECK (allergy_fingerprint IS NULL OR (kind='ALLERGY' AND allergy_fingerprint ~ '^[a-f0-9]{64}$'));
COMMIT;
