-- MEDICURIA V1702 (M23, additive): who approves a maintenance plan and who closes planned work is the hospital's choice.
--  * maintenance_plan_needs_second_person (ships 1, as before): a plan and a maintenance interval are decided by another person than the one who wrote them.
--    0: the same person may, with the right to approve.
--  * planned_work_needs_second_person (ships 1, as before): planned work is closed by another person than the one who linked the work order and the
--    technician. 0: one person may. Until now only the service asked this; the database now does too.
--  * Not touched: a repair is still verified by another person than the technician (V1399), an equipment hold is still released by another person,
--    the asset still leaves use for its service and the calibration evidence is still needed.
--  * The rule in force is stamped at the decision, always from the setting and never from what the writer sent; the checks read the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V013, V1326. Undo: U1702.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.pm_policy_versions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.pm_plan_versions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.pm_occurrences ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.pm_policy_versions.single_person_allowed IS 'M23 maintenance_plan_needs_second_person was 0 when this was decided';
COMMENT ON COLUMN medicuria_operations.pm_plan_versions.single_person_allowed IS 'M23 maintenance_plan_needs_second_person was 0 when this was decided';
COMMENT ON COLUMN medicuria_operations.pm_occurrences.single_person_allowed IS 'M23 planned_work_needs_second_person was 0 when this was closed';

-- The guards of V013: only the stamp is added to what may change.
CREATE OR REPLACE FUNCTION medicuria_operations.m23_versioned_row_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm23_version_history_immutable' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'decision'-'decided_by'-'decided_at'-'single_person_allowed') IS DISTINCT FROM (to_jsonb(OLD)-'decision'-'decided_by'-'decided_at'-'single_person_allowed') THEN
  RAISE EXCEPTION 'm23_version_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NOT ((OLD.decision='PENDING' AND NEW.decision IN('APPROVED','REJECTED') AND NEW.decided_by IS NOT NULL)
      OR (OLD.decision='APPROVED' AND NEW.decision='SUPERSEDED' AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by
          AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)
      OR (NEW.decision=OLD.decision AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by AND NEW.decided_at IS NOT DISTINCT FROM OLD.decided_at)) THEN
  RAISE EXCEPTION 'm23_version_decision_transition_denied' USING ERRCODE='23000';
 END IF;
 RETURN NEW;
END $fn$;

CREATE OR REPLACE FUNCTION medicuria_operations.m23_occurrence_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
DECLARE asset_status text; wo_asset text; wo_state text; cal_ok boolean;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm23_occurrence_history_immutable' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'state'-'work_order_ref'-'linked_by'-'linked_at'-'completed_by'-'completed_at'-'single_person_allowed')
    IS DISTINCT FROM (to_jsonb(OLD)-'state'-'work_order_ref'-'linked_by'-'linked_at'-'completed_by'-'completed_at'-'single_person_allowed') THEN
  RAISE EXCEPTION 'm23_occurrence_content_immutable' USING ERRCODE='23000';
 END IF;
 IF NEW.state=OLD.state THEN
  IF to_jsonb(NEW) IS DISTINCT FROM to_jsonb(OLD) THEN RAISE EXCEPTION 'm23_occurrence_content_immutable' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state='PLANNED' AND NEW.state='CANCELLED' THEN RETURN NEW; END IF;
 IF OLD.state='PLANNED' AND NEW.state='WORK_LINKED' THEN
  SELECT status INTO asset_status FROM medicuria_operations.items
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.asset_ref AND module_id='M23' AND record_type='ASSET';
  IF asset_status IS DISTINCT FROM 'MAINTENANCE' THEN RAISE EXCEPTION 'm23_asset_not_offline_for_service' USING ERRCODE='23000'; END IF;
  SELECT fields->>'assetRef' INTO wo_asset FROM medicuria_operations.items
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND id=NEW.work_order_ref AND module_id='M23' AND record_type='WORK_ORDER';
  IF wo_asset IS DISTINCT FROM NEW.asset_ref::text THEN RAISE EXCEPTION 'm23_work_order_asset_mismatch' USING ERRCODE='23000'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.state='WORK_LINKED' AND NEW.state='COMPLETED' THEN
  SELECT state INTO wo_state FROM medicuria_operations.maintenance_orders
   WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND item_id=NEW.work_order_ref;
  IF wo_state IS DISTINCT FROM 'VERIFIED' THEN RAISE EXCEPTION 'm23_work_order_not_verified' USING ERRCODE='23000'; END IF;
  IF NEW.kind<>'PREVENTIVE' THEN
   SELECT EXISTS(SELECT 1 FROM medicuria_operations.pm_calibrations c
    WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.asset_ref=NEW.asset_ref
      AND c.performed_at>=OLD.linked_at AND c.next_due_at>clock_timestamp()) INTO cal_ok;
   IF NOT cal_ok THEN RAISE EXCEPTION 'm23_calibration_evidence_required' USING ERRCODE='23000'; END IF;
  END IF;
  RETURN NEW;
 END IF;
 RAISE EXCEPTION 'm23_occurrence_transition_denied' USING ERRCODE='23000';
END $fn$;

-- Run before pm_policy_guard, pm_version_guard and pm_occurrence_guard (triggers of one kind run in the order of their names).
CREATE FUNCTION medicuria_operations.m23_decision_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.decision='PENDING' AND NEW.decision IN('APPROVED','REJECTED') THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M23','maintenance_plan_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m23_decision_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m23_policy_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.pm_policy_versions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m23_decision_person_rule();
CREATE TRIGGER a_m23_plan_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.pm_plan_versions FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m23_decision_person_rule();
CREATE FUNCTION medicuria_operations.m23_completion_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state='WORK_LINKED' AND NEW.state='COMPLETED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M23','planned_work_needs_second_person',1)=0;
  IF NOT NEW.single_person_allowed AND (NEW.completed_by=OLD.linked_by OR EXISTS(SELECT 1 FROM medicuria_operations.maintenance_orders m WHERE m.cell_id=NEW.cell_id
    AND m.facility_id=NEW.facility_id AND m.item_id=NEW.work_order_ref AND lower(m.technician_ref)=NEW.completed_by::text)) THEN
   RAISE EXCEPTION 'm23_completion_not_independent' USING ERRCODE='23000'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m23_completion_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m23_completion_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.pm_occurrences FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m23_completion_person_rule();

ALTER TABLE medicuria_operations.pm_policy_versions DROP CONSTRAINT pm_policy_maker_checker,
 ADD CONSTRAINT pm_policy_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
ALTER TABLE medicuria_operations.pm_plan_versions DROP CONSTRAINT pm_version_maker_checker,
 ADD CONSTRAINT pm_version_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by OR single_person_allowed);
COMMIT;
