-- MEDICURIA U1991 (operations-core) - takes V1991 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a steriliser with a failed biological test starts cycles and has its loads released again, as before, and a set to check again is reserved and
-- issued like any other; one person may switch the setting off. Lost: the two stamps and the reasons of emergency issues on the set and its event (the audit
-- record of such an issue stays); the cycles, the tests and their audit records stay.
-- The migrator's list (medicuria_migrator.applied) still names V1991 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
-- V1666 as it was.
CREATE OR REPLACE FUNCTION medicuria_operations.facility_settings_switch_off_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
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
-- V1071 as it was.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_cssd_set_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF (NEW.cell_id,NEW.facility_id,NEW.set_id,NEW.code,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.set_id,OLD.code,OLD.created_by,OLD.created_at)
    OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_cssd_set_immutable'; END IF;
 IF NEW.reserved_case_id IS NOT NULL AND NEW.reserved_case_id IS DISTINCT FROM OLD.reserved_case_id THEN
  IF OLD.reserved_case_id IS NOT NULL THEN RAISE EXCEPTION 'm14_cssd_set_already_reserved'; END IF;
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
  IF OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_expired'; END IF;
 END IF;
 IF NEW.state='ISSUED' AND OLD.state<>'ISSUED' THEN
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
  IF OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_expired'; END IF;
 END IF;
 RETURN NEW;
END $f$;
ALTER TABLE medicuria_operations.m14_cssd_set_events DROP COLUMN emergency_reason;
ALTER TABLE medicuria_operations.m14_cssd_sets DROP COLUMN emergency_by;
ALTER TABLE medicuria_operations.m14_cssd_sets DROP COLUMN emergency_reason;
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP CONSTRAINT m14_cssd_cycle_biological_test;
DROP TRIGGER a_m14_cssd_cycle_biological_rule ON medicuria_operations.m14_cssd_cycles;
DROP FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule();
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP COLUMN biological_failed;
ALTER TABLE medicuria_operations.m14_cssd_cycles DROP COLUMN biological_stop;
COMMIT;
