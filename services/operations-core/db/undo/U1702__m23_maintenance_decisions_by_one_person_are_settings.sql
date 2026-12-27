-- MEDICURIA U1702 (operations-core) - takes V1702 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards a maintenance plan and interval are decided by another person in every case again, and only the service asks who closes planned work.
-- It stops while a plan or interval one person approved is in force: the earlier check would refuse to replace it. Have another person approve a newer one first.
-- Lost: the stamp; the decisions and their audit records stay. NOT VALID: finished decisions one person took are kept as they are.
-- The migrator's list (medicuria_migrator.applied) still names V1702 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
LOCK TABLE medicuria_operations.pm_policy_versions,medicuria_operations.pm_plan_versions,medicuria_operations.pm_occurrences IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide rows from the check: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_operations.pm_policy_versions WHERE decision='APPROVED' AND decided_by=proposed_by)
  OR EXISTS(SELECT 1 FROM medicuria_operations.pm_plan_versions WHERE decision='APPROVED' AND decided_by=proposed_by) THEN
  RAISE EXCEPTION 'a maintenance plan or interval one person approved is in force: keep V1702'; END IF;
END $u$;
DROP TRIGGER a_m23_policy_person_rule ON medicuria_operations.pm_policy_versions;
DROP TRIGGER a_m23_plan_person_rule ON medicuria_operations.pm_plan_versions;
DROP TRIGGER a_m23_completion_person_rule ON medicuria_operations.pm_occurrences;
DROP FUNCTION medicuria_operations.m23_decision_person_rule();
DROP FUNCTION medicuria_operations.m23_completion_person_rule();
ALTER TABLE medicuria_operations.pm_policy_versions DROP CONSTRAINT pm_policy_maker_checker;
ALTER TABLE medicuria_operations.pm_policy_versions ADD CONSTRAINT pm_policy_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by) NOT VALID;
ALTER TABLE medicuria_operations.pm_plan_versions DROP CONSTRAINT pm_version_maker_checker;
ALTER TABLE medicuria_operations.pm_plan_versions ADD CONSTRAINT pm_version_maker_checker CHECK(decided_by IS NULL OR decided_by<>proposed_by) NOT VALID;
ALTER TABLE medicuria_operations.pm_policy_versions DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.pm_plan_versions DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.pm_occurrences DROP COLUMN single_person_allowed;
CREATE OR REPLACE FUNCTION medicuria_operations.m23_versioned_row_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm23_version_history_immutable' USING ERRCODE='23000'; END IF;
 IF (to_jsonb(NEW)-'decision'-'decided_by'-'decided_at') IS DISTINCT FROM (to_jsonb(OLD)-'decision'-'decided_by'-'decided_at') THEN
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
 IF (to_jsonb(NEW)-'state'-'work_order_ref'-'linked_by'-'linked_at'-'completed_by'-'completed_at')
    IS DISTINCT FROM (to_jsonb(OLD)-'state'-'work_order_ref'-'linked_by'-'linked_at'-'completed_by'-'completed_at') THEN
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
COMMIT;
