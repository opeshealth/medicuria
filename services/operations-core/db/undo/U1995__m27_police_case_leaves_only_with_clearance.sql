-- MEDICURIA U1995 (operations-core) - takes V1995 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again:
-- the newer one calls m27_police_clearance_missing at every release.
-- Afterwards a body of a police case leaves without a written clearance again, and one person may switch the setting off. Lost: the stamp; the releases, their
-- clearances and the police notices stay.
-- The migrator's list (medicuria_migrator.applied) still names V1995 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
-- V1991 as it was.
CREATE OR REPLACE FUNCTION medicuria_operations.facility_settings_switch_off_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE safe jsonb:=CASE WHEN NEW.setting_key LIKE '%second\_person' THEN '1'::jsonb WHEN NEW.setting_key LIKE '%\_person\_allowed' THEN '0'::jsonb
  WHEN NEW.setting_key IN('supplier_payment_separate_people','request_receipt_by_other_required','invoice_cancellation_needs_request','supplier_change_confirmation','stores_journal_requires_signed_period','cssd_failed_biological_test_stops_steriliser') THEN '1'::jsonb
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
ALTER TABLE medicuria_operations.mortuary_register_records DROP CONSTRAINT mortuary_register_police_clearance;
DROP TRIGGER mortuary_register_police_rule ON medicuria_operations.mortuary_register_records;
DROP FUNCTION medicuria_operations.mortuary_register_police_rule();
ALTER TABLE medicuria_operations.mortuary_register_records DROP COLUMN police_clearance_missing;
DROP FUNCTION medicuria_operations.m27_police_clearance_missing(uuid,uuid,uuid,text);
DROP FUNCTION medicuria_operations.m27_cause_needs_police(text);
COMMIT;
