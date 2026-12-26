-- MEDICURIA V015 (M26, additive): allergies the kitchen's list has no code for are kept in the words of the record.
--  * Until now such a patient reached the kitchen as "allergies not verified" and got no diet and no meal, and nobody there could read what the allergy is.
--  * allergy_snapshots.allergy_words with the version they belong to: words of another version are never read. The list stays withdrawn: nothing is
--    assumed safe, and the service still compares no words.
--  * dietary_orders.allergy_words_confirmed: the words the approver read and confirmed. They cannot change afterwards, and the database accepts them only
--    when they are the words on record at that moment. A new version of the allergies stops the meals and needs a new confirmation.
--  * The earlier service keeps working: it neither reads nor writes the columns. No stored row changes.
BEGIN;
ALTER TABLE medicuria_nutrition.allergy_snapshots
 ADD COLUMN allergy_words text[],
 ADD COLUMN allergy_words_version bigint,
 ADD CONSTRAINT allergy_words_with_version CHECK((allergy_words IS NULL) = (allergy_words_version IS NULL)
  AND (allergy_words IS NULL OR cardinality(allergy_words) BETWEEN 1 AND 64));
ALTER TABLE medicuria_nutrition.dietary_orders
 ADD COLUMN allergy_words_confirmed text[],
 ADD CONSTRAINT allergy_words_confirmed_by_approver CHECK(allergy_words_confirmed IS NULL
  OR (cardinality(allergy_words_confirmed) BETWEEN 1 AND 64 AND approver_id IS NOT NULL AND reconciled_allergy_version IS NOT NULL));
CREATE OR REPLACE FUNCTION medicuria_nutrition.protect_order_content() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP = 'DELETE' THEN
  RAISE EXCEPTION 'm26_immutable_record: dietary orders are never deleted'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 IF OLD.status <> 'PRESCRIBED' AND (
   NEW.patient_ref IS DISTINCT FROM OLD.patient_ref OR NEW.clinical_order_ref IS DISTINCT FROM OLD.clinical_order_ref
   OR NEW.diet_category IS DISTINCT FROM OLD.diet_category OR NEW.texture IS DISTINCT FROM OLD.texture
   OR NEW.restrictions IS DISTINCT FROM OLD.restrictions OR NEW.excluded_allergens IS DISTINCT FROM OLD.excluded_allergens
   OR NEW.meal_timing IS DISTINCT FROM OLD.meal_timing OR NEW.special_instructions IS DISTINCT FROM OLD.special_instructions
   OR NEW.effective_from IS DISTINCT FROM OLD.effective_from OR NEW.effective_to IS DISTINCT FROM OLD.effective_to
   OR NEW.prescriber_id IS DISTINCT FROM OLD.prescriber_id OR NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id
   OR (OLD.approver_id IS NOT NULL AND (NEW.approver_id IS DISTINCT FROM OLD.approver_id
       OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
       OR NEW.reconciled_allergy_version IS DISTINCT FROM OLD.reconciled_allergy_version
       OR NEW.allergy_words_confirmed IS DISTINCT FROM OLD.allergy_words_confirmed)))
 THEN
  RAISE EXCEPTION 'm26_immutable_record: approved dietary order content cannot change'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 IF OLD.status IN ('SUPERSEDED','CANCELLED','REVOKED','EXPIRED') AND NEW.status <> OLD.status THEN
  RAISE EXCEPTION 'm26_immutable_record: terminal dietary order status cannot change'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 -- A confirmation holds for the words that are on record at that moment, never for others.
 IF OLD.status = 'PRESCRIBED' AND NEW.status = 'APPROVED' AND NEW.allergy_words_confirmed IS NOT NULL AND NOT EXISTS (
   SELECT 1 FROM medicuria_nutrition.allergy_snapshots s WHERE s.cell_id = NEW.cell_id AND s.facility_id = NEW.facility_id AND s.patient_ref = NEW.patient_ref
    AND s.withdrawal_state = 'WITHDRAWN' AND s.source_version = NEW.reconciled_allergy_version AND s.allergy_words_version = s.source_version
    AND s.allergy_words = NEW.allergy_words_confirmed)
 THEN
  RAISE EXCEPTION 'm26_allergy_words_not_on_record: the confirmed allergies are not those of the patient'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
COMMIT;
