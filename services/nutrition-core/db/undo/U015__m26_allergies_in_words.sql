-- MEDICURIA U015 (M26) - takes V015 back. Run by a person, never by the migrator, after the earlier service runs again. The words kept on approved orders
-- are lost with the column: export medicuria_nutrition.dietary_orders first if any order has them. The audit records stay.
BEGIN;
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
       OR NEW.reconciled_allergy_version IS DISTINCT FROM OLD.reconciled_allergy_version)))
 THEN
  RAISE EXCEPTION 'm26_immutable_record: approved dietary order content cannot change'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 IF OLD.status IN ('SUPERSEDED','CANCELLED','REVOKED','EXPIRED') AND NEW.status <> OLD.status THEN
  RAISE EXCEPTION 'm26_immutable_record: terminal dietary order status cannot change'
   USING ERRCODE = 'integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
ALTER TABLE medicuria_nutrition.dietary_orders DROP COLUMN allergy_words_confirmed;
ALTER TABLE medicuria_nutrition.allergy_snapshots DROP COLUMN allergy_words, DROP COLUMN allergy_words_version;
COMMIT;
