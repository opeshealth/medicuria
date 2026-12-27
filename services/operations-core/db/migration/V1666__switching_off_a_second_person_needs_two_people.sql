-- MEDICURIA V1666 (additive): switching off a rule that asks for a second person takes a second person.
--  * A setting asks for a second person when its key ends with "second_person" (1 = asks) or "_person_allowed" (0 = asks). FacilitySettings.safeValue
--    reads the name the same way, so a new setting is covered without a new migration.
--  * Some protections are named one by one, because their name does not say it (FacilitySettings.NAMED_SAFE).
--  * The address of the staff app (M29 staff_app_download) takes a second person for every change: staff type their PIN into what it offers.
--  * The amount above which a purchase needs two signatures (M21) takes a second person for every change as well.
--  * The service may write the value that switches such a rule off only after another person approved exactly that change (V656). Switching a rule on needs one.
--  * The hospital may choose otherwise with M29 switch_off_needs_second_person = 0; that key ends the same way, so this choice takes two people too.
--  * Values in force stay as they are: only a change is checked. The service always names its hospital for the transaction (row-level security); the deployment does not, and is not held by this rule.
-- No stored row changes. The earlier service keeps working, except that its direct switch-off of such a rule is refused. Undo: U1666.
BEGIN;
CREATE FUNCTION medicuria_operations.facility_settings_switch_off_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE safe jsonb:=CASE WHEN NEW.setting_key LIKE '%second\_person' THEN '1'::jsonb WHEN NEW.setting_key LIKE '%\_person\_allowed' THEN '0'::jsonb
  WHEN NEW.setting_key IN('supplier_payment_separate_people','request_receipt_by_other_required','invoice_cancellation_needs_request','supplier_change_confirmation','stores_journal_requires_signed_period') THEN '1'::jsonb
  WHEN NEW.setting_key IN('theatre_exception_before_confirmation','recall_close_releases_stock','cashier_collects_own_posted_charges','consultation_accepts_unverified_transfer','services_accept_unverified_transfer','discharge_accepts_unverified_transfer') THEN '0'::jsonb END;
 every_change boolean:=(NEW.module_id,NEW.setting_key) IN(('M29','staff_app_download'),('M21','two_signatures_above_minor'));
 base bigint:=0;
BEGIN
 IF NULLIF(current_setting('medicuria.cell',true),'') IS NULL OR (NOT every_change AND (safe IS NULL OR NEW.value=safe)) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN
  IF (every_change AND OLD.value=NEW.value) OR (NOT every_change AND OLD.value<>safe) THEN RETURN NEW; END IF;
  base:=OLD.version;
 END IF;
 IF medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M29','switch_off_needs_second_person',1)<>1 THEN RETURN NEW; END IF;
 -- The table of proposals refuses an approval by the proposer.
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_setting_proposals p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
   AND p.module_id=NEW.module_id AND p.setting_key=NEW.setting_key AND p.base_version=base AND p.value=NEW.value AND p.status='APPROVED' AND p.decided_by=NEW.updated_by) THEN
  RAISE EXCEPTION 'switch_off_needs_second_person' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.facility_settings_switch_off_rule() FROM PUBLIC;
-- A proposed address is a word, which the settings table accepts since V1283; the proposals accepted numbers and lists only.
ALTER TABLE medicuria_operations.facility_setting_proposals DROP CONSTRAINT facility_setting_proposals_value_check;
ALTER TABLE medicuria_operations.facility_setting_proposals ADD CONSTRAINT facility_setting_proposals_value_check CHECK(jsonb_typeof(value) IN('number','array','string') AND octet_length(value::text)<=16384);
CREATE TRIGGER facility_settings_switch_off BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.facility_settings_switch_off_rule();
COMMIT;
