-- MEDICURIA V1704 (M23, M25, additive): three more steps that always asked two people follow a setting. Each ships 1, as before.
--  * M23 safety_hold_needs_second_person: a safety hold on equipment is released by another person than the one who placed it.
--  * M23 repair_check_needs_second_person: a repair is verified by another person than the technician, the one who finished it and the one who opened it.
--    Until now only the service asked this; the database now does too.
--  * M25 trip_cost_needs_second_person: the cost of a trip is decided by another person than the one who recorded it.
-- They protect patients and money: a change of one of them needs a reason and a second person (FacilitySettings.TWO_PERSON_KEYS, V1703).
-- The rule in force is stamped on the row, always from the setting and never from what the writer sent; the checks read the stamp.
-- The earlier service keeps working: it refuses the same person in every case. Stored rows are not changed. Needs V1326, V1703. Undo: U1704.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_operations.pm_safety_holds ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.maintenance_orders ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.transport_cost_decisions ADD COLUMN single_person_allowed boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN medicuria_operations.pm_safety_holds.single_person_allowed IS 'M23 safety_hold_needs_second_person was 0 when this was released';
COMMENT ON COLUMN medicuria_operations.maintenance_orders.single_person_allowed IS 'M23 repair_check_needs_second_person was 0 when this was verified';
COMMENT ON COLUMN medicuria_operations.transport_cost_decisions.single_person_allowed IS 'M25 trip_cost_needs_second_person was 0 when this was decided';

CREATE FUNCTION medicuria_operations.m23_hold_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.released_at IS NULL AND NEW.released_at IS NOT NULL THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M23','safety_hold_needs_second_person',1)=0;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m23_hold_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m23_hold_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.pm_safety_holds
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m23_hold_person_rule();
ALTER TABLE medicuria_operations.pm_safety_holds DROP CONSTRAINT pm_safety_holds_check,
 ADD CONSTRAINT pm_safety_holds_check CHECK((released_at IS NULL AND released_by IS NULL AND release_ref IS NULL)
  OR (released_at IS NOT NULL AND released_by IS NOT NULL AND release_ref IS NOT NULL AND (released_by<>placed_by OR single_person_allowed) AND release_ref<>''));

-- The work order itself was changed just before, in the same transaction: its last actor is the person who verifies.
CREATE FUNCTION medicuria_operations.m23_repair_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE opener uuid; verifier uuid;
BEGIN
 IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false; RETURN NEW; END IF;
 NEW.single_person_allowed:=OLD.single_person_allowed;
 IF OLD.state<>'VERIFIED' AND NEW.state='VERIFIED' THEN
  NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M23','repair_check_needs_second_person',1)=0;
  SELECT i.created_by,i.last_actor INTO opener,verifier FROM medicuria_operations.items i WHERE i.cell_id=NEW.cell_id AND i.facility_id=NEW.facility_id AND i.id=NEW.item_id;
  IF NOT NEW.single_person_allowed AND (verifier=opener OR lower(coalesce(NEW.technician_ref,''))=verifier::text
    OR verifier=(SELECT e.actor_id FROM medicuria_operations.audit_events e WHERE e.cell_id=NEW.cell_id AND e.facility_id=NEW.facility_id AND e.item_id=NEW.item_id
     AND e.action='COMPLETE_WORK' ORDER BY e.item_version DESC LIMIT 1)) THEN
   RAISE EXCEPTION 'm23_repair_verifier_not_independent' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m23_repair_person_rule() FROM PUBLIC;
CREATE TRIGGER a_m23_repair_person_rule BEFORE INSERT OR UPDATE ON medicuria_operations.maintenance_orders
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m23_repair_person_rule();

-- The guard of V622, with the setting stamped first.
CREATE OR REPLACE FUNCTION medicuria_operations.transport_cost_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
DECLARE c record;
BEGIN
 IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'transport_cost_decision_append_only' USING ERRCODE='42501'; END IF;
 SELECT cell_id,facility_id,recorded_by INTO c FROM medicuria_operations.transport_cost_references WHERE cost_id=NEW.cost_id;
 IF c IS NULL OR c.cell_id<>NEW.cell_id OR c.facility_id<>NEW.facility_id THEN RAISE EXCEPTION 'transport_cost_not_found' USING ERRCODE='23503'; END IF;
 NEW.single_person_allowed:=medicuria_operations.hospital_setting(NEW.cell_id,NEW.facility_id,'M25','trip_cost_needs_second_person',1)=0;
 IF c.recorded_by=NEW.decided_by AND NOT NEW.single_person_allowed THEN RAISE EXCEPTION 'transport_cost_same_person' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $g$;
COMMIT;
