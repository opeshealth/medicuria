-- MEDICURIA V017 (M26, additive): whether four steps of the kitchen need a second person is the hospital's choice. Each ships 2, as before:
--  * tray_acknowledgement_people: the ward confirms a tray; 1: the person who delivered it may.
--  * incident_resolution_people: an incident is closed; 1: the person who reported it may. Until now only the service asked this; the database now does too.
--  * substitution_people: a replacement food is decided; 1: the person who proposed it may. The allergy check of the replacement is unchanged.
--  * cooked_meal_release_people: a meal leaves the kitchen; 1: the person who cooked it may allow it. V016 refused the cook in every case.
-- The rule in force is stamped on the row by a trigger, always from the setting and never from what the writer sent; the check reads that stamp.
-- No stored row changes. The earlier service keeps working: it refuses the same person in every case.
-- NOT VALID on incidents: earlier rows were only checked by the service; every new or changed row is checked. Undo: U017.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE medicuria_nutrition.trays
 ADD COLUMN own_acknowledgement_allowed boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT ack_independent,
 ADD CONSTRAINT ack_independent CHECK(acknowledged_by IS NULL OR acknowledged_by <> delivered_by OR own_acknowledgement_allowed);
ALTER TABLE medicuria_nutrition.substitutions
 ADD COLUMN own_decision_allowed boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT subst_decider_independent,
 ADD CONSTRAINT subst_decider_independent CHECK(decided_by IS NULL OR decided_by <> proposed_by OR own_decision_allowed);
ALTER TABLE medicuria_nutrition.delivery_incidents
 ADD COLUMN own_resolution_allowed boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT incident_resolver_independent CHECK(resolved_by IS NULL OR resolved_by <> reporter_id OR own_resolution_allowed) NOT VALID;
ALTER TABLE medicuria_nutrition.production_batches
 ADD COLUMN own_cooking_release_allowed boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT dispatch_independent,
 ADD CONSTRAINT dispatch_independent CHECK(dispatch_approved_by IS NULL
  OR ((dispatch_approved_by IS DISTINCT FROM prepared_by OR own_cooking_release_allowed) AND (dispatch_approved_by <> planned_by OR own_dispatch_allowed)));
-- True when the hospital saved 1 for this step; no saved value: two people.
CREATE FUNCTION medicuria_nutrition.one_person_may(p_cell uuid,p_facility uuid,p_key text) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.value='1'::jsonb FROM medicuria_nutrition.facility_settings s WHERE s.cell_id=p_cell AND s.facility_id=p_facility AND s.setting_key=p_key),false)
$f$;
CREATE FUNCTION medicuria_nutrition.stamp_tray_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND NEW.acknowledged_by IS NOT DISTINCT FROM OLD.acknowledged_by THEN NEW.own_acknowledgement_allowed:=OLD.own_acknowledgement_allowed;
 ELSE NEW.own_acknowledgement_allowed:=NEW.acknowledged_by IS NOT NULL AND medicuria_nutrition.one_person_may(NEW.cell_id,NEW.facility_id,'tray_acknowledgement_people'); END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_nutrition.stamp_substitution_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND NEW.decided_by IS NOT DISTINCT FROM OLD.decided_by THEN NEW.own_decision_allowed:=OLD.own_decision_allowed;
 ELSE NEW.own_decision_allowed:=NEW.decided_by IS NOT NULL AND medicuria_nutrition.one_person_may(NEW.cell_id,NEW.facility_id,'substitution_people'); END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_nutrition.stamp_incident_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND NEW.resolved_by IS NOT DISTINCT FROM OLD.resolved_by THEN NEW.own_resolution_allowed:=OLD.own_resolution_allowed;
 ELSE NEW.own_resolution_allowed:=NEW.resolved_by IS NOT NULL AND medicuria_nutrition.one_person_may(NEW.cell_id,NEW.facility_id,'incident_resolution_people'); END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_nutrition.stamp_batch_person_rule() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='UPDATE' AND NEW.dispatch_approved_by IS NOT DISTINCT FROM OLD.dispatch_approved_by THEN NEW.own_cooking_release_allowed:=OLD.own_cooking_release_allowed;
 ELSE NEW.own_cooking_release_allowed:=NEW.dispatch_approved_by IS NOT NULL AND medicuria_nutrition.one_person_may(NEW.cell_id,NEW.facility_id,'cooked_meal_release_people'); END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER a_batch_person_rule BEFORE INSERT OR UPDATE ON medicuria_nutrition.production_batches FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.stamp_batch_person_rule();
CREATE TRIGGER a_tray_person_rule BEFORE INSERT OR UPDATE ON medicuria_nutrition.trays FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.stamp_tray_person_rule();
CREATE TRIGGER a_substitution_person_rule BEFORE INSERT OR UPDATE ON medicuria_nutrition.substitutions FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.stamp_substitution_person_rule();
CREATE TRIGGER a_incident_person_rule BEFORE INSERT OR UPDATE ON medicuria_nutrition.delivery_incidents FOR EACH ROW EXECUTE FUNCTION medicuria_nutrition.stamp_incident_person_rule();
REVOKE ALL ON FUNCTION medicuria_nutrition.one_person_may(uuid,uuid,text),medicuria_nutrition.stamp_tray_person_rule(),medicuria_nutrition.stamp_substitution_person_rule(),
 medicuria_nutrition.stamp_incident_person_rule(),medicuria_nutrition.stamp_batch_person_rule() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_nutrition.one_person_may(uuid,uuid,text) TO medicuria_nutrition_runtime;
COMMIT;
