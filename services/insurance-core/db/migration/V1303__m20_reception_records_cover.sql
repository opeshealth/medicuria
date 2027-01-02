-- MEDICURIA M20 V1303 (additive): whether the registration desk records a patient's insurance cover is the hospital's choice (owner, 28 December 2026).
-- Setting reception_records_cover, shipped OFF: as before, only the insurance desk (m20:coverage) records a cover and the registration desk sends the
-- patient there with the card. ON: a person with the desk's own narrow right m20:cover_record_desk records the insurer, the member number and the dates.
-- Like every setting of this table it is changed by a proposal with a reason that another person approves (V538): a recorded cover decides who pays.
-- The service marks a cover it took from the desk (coverages.recorded_at_desk) and the database refuses that mark while the setting is off, so the
-- rule cannot be bypassed by a changed service. Rows written before stay unmarked: the insurance desk recorded them.
-- Apply before the insurance service of the same release; the earlier service keeps working (it never writes the mark and never proposes the key).
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_setting_key_check;
ALTER TABLE medicuria_insurance.register_setting_changes DROP CONSTRAINT register_setting_changes_value_shape;
ALTER TABLE medicuria_insurance.register_setting_changes
 ADD CONSTRAINT register_setting_changes_setting_key_check CHECK(setting_key IN('register_single_person_allowed','payer_chase_days','insurer_answer_recorder','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person','reception_records_cover')),
 ADD CONSTRAINT register_setting_changes_value_shape CHECK(
  (setting_key IN('register_single_person_allowed','claim_second_person_required','insurer_setup_second_person','insurer_agreement_second_person','claim_check_second_person','claim_payment_answer_second_person','claim_write_off_second_person','reception_records_cover') AND value IS NOT NULL AND int_value IS NULL AND text_value IS NULL) OR
  (setting_key='payer_chase_days' AND value IS NULL AND int_value IS NOT NULL AND int_value BETWEEN 1 AND 365 AND text_value IS NULL) OR
  (setting_key='insurer_answer_recorder' AND value IS NULL AND int_value IS NULL AND text_value IS NOT NULL
   AND text_value IN('FINANCE_MANAGER','INSURANCE_OFFICER','EITHER')));
-- Does the registration desk record covers? The newest approved decision; none means no. Read under the caller's own row-level security.
CREATE FUNCTION medicuria_insurance.reception_records_cover(cell uuid,facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT c.value FROM medicuria_insurance.register_setting_changes c WHERE c.cell_id=cell AND c.facility_id=facility
  AND c.setting_key='reception_records_cover' AND c.status='APPROVED' ORDER BY c.decided_at DESC LIMIT 1),false)
$f$;
ALTER TABLE medicuria_insurance.coverages ADD COLUMN recorded_at_desk boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_insurance.coverages.recorded_at_desk IS 'True when the registration desk recorded this cover under the setting reception_records_cover (V1303)';
CREATE FUNCTION medicuria_insurance.desk_cover_needs_the_setting() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.recorded_at_desk AND NOT medicuria_insurance.reception_records_cover(NEW.cell_id,NEW.facility_id) THEN
  RAISE EXCEPTION 'm20_reception_cover_off: the registration desk does not record covers in this hospital' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER m20_desk_cover_needs_the_setting BEFORE INSERT ON medicuria_insurance.coverages
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.desk_cover_needs_the_setting();
-- The mark says who recorded the cover: it is never changed afterwards.
CREATE FUNCTION medicuria_insurance.desk_cover_mark_is_kept() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NEW.recorded_at_desk IS DISTINCT FROM OLD.recorded_at_desk THEN
  RAISE EXCEPTION 'm20_desk_cover_mark_is_kept' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER m20_desk_cover_mark_is_kept BEFORE UPDATE OF recorded_at_desk ON medicuria_insurance.coverages
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.desk_cover_mark_is_kept();
COMMIT;
