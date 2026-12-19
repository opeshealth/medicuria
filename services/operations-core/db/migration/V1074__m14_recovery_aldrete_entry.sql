-- MEDICURIA V1074 (M14): the recovery nurse can record the Aldrete score on its own, right on the handover screen, so a patient is never
-- held in recovery for want of a configured criterion. criterion_code 'ALDRETE' is reserved for that entry: it must carry aldrete_score
-- and needs no RECOVERY_CRITERION configuration. Every other criterion keeps the V083 rule (configured and active). Case state rule unchanged.
BEGIN;
CREATE OR REPLACE FUNCTION medicuria_operations.m14_recovery_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id AND c.state='RECOVERY') THEN
  RAISE EXCEPTION 'm14_recovery_wrong_case_state'; END IF;
 IF NEW.criterion_code='ALDRETE' THEN
  IF NEW.aldrete_score IS NULL THEN RAISE EXCEPTION 'm14_recovery_score_missing'; END IF;
  RETURN NEW;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.kind='RECOVERY_CRITERION' AND e.code=NEW.criterion_code AND e.status='ACTIVE') THEN
  RAISE EXCEPTION 'm14_recovery_criterion_not_configured'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m14_recovery_guard() FROM PUBLIC;
COMMIT;
