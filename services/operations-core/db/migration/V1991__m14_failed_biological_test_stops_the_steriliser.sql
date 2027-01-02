-- MEDICURIA V1991 (M14, additive): a steriliser whose last biological test failed starts no cycle and has no load released until a test passes.
--  * Until now a failed biological test only sent a message: the machine could run on and its loads could be released as sterile.
--    Setting M14 cssd_failed_biological_test_stops_steriliser (ships 1). 0: the hospital only warns and lists the sets to check again.
--  * The rule in force and the last test are stamped on the cycle when it starts and again when it is released, always from the setting and the test
--    register, never from what the writer sent; the check reads the two stamps.
--  * Failing or recalling a load stays possible at any time. A failed indicator is never released, whatever this setting says (V538).
--  * A set sterilised between the last passing test and a failed one is not reserved and not issued while the setting is on, until its load is recalled or
--    it is cleaned and sterilised again. In a true emergency it is issued with a written reason, kept on the set and for good on its add-only event.
--  * Switching this setting off takes two people: its name joins the list of V1666 (FacilitySettings.NAMED_SAFE).
-- The earlier service keeps working: it is refused by the check where the rule applies. Stored rows are not changed. Needs V1326 (hospital_setting). Undo: U1991.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD COLUMN biological_stop boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD COLUMN biological_failed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.m14_cssd_cycles.biological_stop IS 'M14 cssd_failed_biological_test_stops_steriliser was 1 when the cycle started or its load was released';
COMMENT ON COLUMN medicuria_operations.m14_cssd_cycles.biological_failed IS 'the last biological test of the steriliser was a failed one at that moment';
-- Runs before m14_cssd_cycle_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND NOT (OLD.state='CHECK' AND NEW.state='RELEASED') THEN
  NEW.biological_stop:=OLD.biological_stop; NEW.biological_failed:=OLD.biological_failed; RETURN NEW;
 END IF;
 NEW.biological_stop:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M14','cssd_failed_biological_test_stops_steriliser',1)=1;
 NEW.biological_failed:=COALESCE((SELECT e.result='FAIL' FROM medicuria_operations.m14_cssd_steriliser_events e
  WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.sterilizer_id=NEW.sterilizer_id AND e.kind='BIOLOGICAL_TEST'
  ORDER BY e.occurred_at DESC,e.event_id DESC LIMIT 1),false);
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule() FROM PUBLIC;
CREATE TRIGGER a_m14_cssd_cycle_biological_rule BEFORE INSERT OR UPDATE ON medicuria_operations.m14_cssd_cycles
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_cssd_cycle_biological_rule();
ALTER TABLE medicuria_operations.m14_cssd_cycles ADD CONSTRAINT m14_cssd_cycle_biological_test CHECK(NOT (biological_stop AND biological_failed));

ALTER TABLE medicuria_operations.m14_cssd_sets ADD COLUMN emergency_reason varchar(500);
ALTER TABLE medicuria_operations.m14_cssd_sets ADD COLUMN emergency_by uuid;
COMMENT ON COLUMN medicuria_operations.m14_cssd_sets.emergency_reason IS 'why a set to check again was issued in an emergency; empty once the set is back';
ALTER TABLE medicuria_operations.m14_cssd_set_events ADD COLUMN emergency_reason varchar(500)
 CHECK(emergency_reason IS NULL OR (action='ISSUED' AND case_id IS NOT NULL AND length(btrim(emergency_reason))>=8));
-- V1071 with the rule for a set to check again.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_cssd_set_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE check_again boolean:=false;
BEGIN
 IF (NEW.cell_id,NEW.facility_id,NEW.set_id,NEW.code,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.cell_id,OLD.facility_id,OLD.set_id,OLD.code,OLD.created_by,OLD.created_at)
    OR NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_cssd_set_immutable'; END IF;
 -- Given to a case now: was the set sterilised between the last passing biological test and a failed one, and does the hospital let that stop it?
 IF (NEW.reserved_case_id IS NOT NULL AND NEW.reserved_case_id IS DISTINCT FROM OLD.reserved_case_id) OR (NEW.state='ISSUED' AND OLD.state<>'ISSUED') THEN
  check_again:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M14','cssd_failed_biological_test_stops_steriliser',1)=1 AND EXISTS(
   SELECT 1 FROM medicuria_operations.m14_cssd_cycles c WHERE c.cell_id=OLD.cell_id AND c.facility_id=OLD.facility_id AND c.cycle_id=OLD.last_cycle_id AND c.state='RELEASED'
    AND (SELECT t.result FROM medicuria_operations.m14_cssd_steriliser_events t WHERE t.cell_id=c.cell_id AND t.facility_id=c.facility_id AND t.sterilizer_id=c.sterilizer_id
     AND t.kind='BIOLOGICAL_TEST' AND t.occurred_at>c.started_at ORDER BY t.occurred_at,t.event_id LIMIT 1)='FAIL');
 END IF;
 IF NEW.reserved_case_id IS NOT NULL AND NEW.reserved_case_id IS DISTINCT FROM OLD.reserved_case_id THEN
  IF OLD.reserved_case_id IS NOT NULL THEN RAISE EXCEPTION 'm14_cssd_set_already_reserved'; END IF;
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
  IF OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_expired'; END IF;
  IF check_again THEN RAISE EXCEPTION 'm14_cssd_set_to_check_again'; END IF;
 END IF;
 IF NEW.state='ISSUED' AND OLD.state<>'ISSUED' THEN
  IF OLD.state<>'STERILE' OR OLD.sterile_until IS NULL THEN RAISE EXCEPTION 'm14_cssd_set_not_sterile'; END IF;
  IF OLD.sterile_until<medicuria_operations.m14_cssd_today() THEN RAISE EXCEPTION 'm14_cssd_set_expired'; END IF;
  -- The way through in a true emergency: a written reason, in the name of the signed-in person.
  IF check_again AND (length(btrim(COALESCE(NEW.emergency_reason,'')))<8 OR NEW.emergency_by IS NULL
    OR NEW.emergency_by IS DISTINCT FROM NULLIF(current_setting('medicuria.m14_actor',true),'')::uuid) THEN RAISE EXCEPTION 'm14_cssd_set_to_check_again'; END IF;
  IF NOT check_again THEN NEW.emergency_reason:=NULL; NEW.emergency_by:=NULL; END IF;
 ELSIF NEW.state='ISSUED' THEN NEW.emergency_reason:=OLD.emergency_reason; NEW.emergency_by:=OLD.emergency_by;
 ELSE NEW.emergency_reason:=NULL; NEW.emergency_by:=NULL;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_cssd_set_guard() FROM PUBLIC;
-- V1666 with this setting among the named ones.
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
REVOKE ALL ON FUNCTION medicuria_operations.facility_settings_switch_off_rule() FROM PUBLIC;
COMMIT;
