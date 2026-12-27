-- MEDICURIA U1704 (operations-core) - takes V1704 back. Run by a person, never by the migrator, and only after the earlier operations-core runs again.
-- Afterwards another person releases a hold, verifies a repair and decides a trip cost in every case again. Lost: the stamps; the rows and their audit stay.
-- NOT VALID: holds one person released are kept as they are; a released hold is never changed again (m23_hold_guard), so the check cannot stop anything.
-- The migrator's list (medicuria_migrator.applied) still names V1704 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_m23_hold_person_rule ON medicuria_operations.pm_safety_holds;
DROP FUNCTION medicuria_operations.m23_hold_person_rule();
DROP TRIGGER a_m23_repair_person_rule ON medicuria_operations.maintenance_orders;
DROP FUNCTION medicuria_operations.m23_repair_person_rule();
ALTER TABLE medicuria_operations.pm_safety_holds DROP CONSTRAINT pm_safety_holds_check;
ALTER TABLE medicuria_operations.pm_safety_holds ADD CONSTRAINT pm_safety_holds_check CHECK((released_at IS NULL AND released_by IS NULL AND release_ref IS NULL)
 OR (released_at IS NOT NULL AND released_by IS NOT NULL AND release_ref IS NOT NULL AND released_by<>placed_by AND release_ref<>'')) NOT VALID;
CREATE OR REPLACE FUNCTION medicuria_operations.transport_cost_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE c record;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'transport_cost_decision_append_only' USING ERRCODE='42501'; END IF;
 SELECT cell_id,facility_id,recorded_by INTO c FROM medicuria_operations.transport_cost_references WHERE cost_id=NEW.cost_id;
 IF c IS NULL OR c.cell_id<>NEW.cell_id OR c.facility_id<>NEW.facility_id THEN RAISE EXCEPTION 'transport_cost_not_found' USING ERRCODE='23503'; END IF;
 IF c.recorded_by=NEW.decided_by THEN RAISE EXCEPTION 'transport_cost_same_person' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
ALTER TABLE medicuria_operations.pm_safety_holds DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.maintenance_orders DROP COLUMN single_person_allowed;
ALTER TABLE medicuria_operations.transport_cost_decisions DROP COLUMN single_person_allowed;
COMMIT;
