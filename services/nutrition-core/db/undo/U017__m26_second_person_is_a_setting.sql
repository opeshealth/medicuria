-- MEDICURIA U017 (nutrition-core) - takes V017 back. Run by a person, never by the migrator, and only after the earlier nutrition-core runs again.
-- Afterwards the four steps need another person in every case again. Lost: the stamps; the rows and their audit records stay.
-- Rows finished before this ran are left out of the checks by their time, so a tray one person confirmed can still come back; every later one is checked.
-- The migrator's list (medicuria_migrator.applied) still names V017 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL lock_timeout='10s';
DROP TRIGGER a_batch_person_rule ON medicuria_nutrition.production_batches;
DROP FUNCTION medicuria_nutrition.stamp_batch_person_rule();
ALTER TABLE medicuria_nutrition.production_batches DROP CONSTRAINT dispatch_independent;
DO $u$ BEGIN EXECUTE format('ALTER TABLE medicuria_nutrition.production_batches ADD CONSTRAINT dispatch_independent CHECK(dispatch_approved_by IS NULL OR dispatch_approved_at < %L::timestamptz OR (dispatch_approved_by IS DISTINCT FROM prepared_by AND (dispatch_approved_by <> planned_by OR own_dispatch_allowed)))',clock_timestamp()); END $u$;
ALTER TABLE medicuria_nutrition.production_batches DROP COLUMN own_cooking_release_allowed;
DROP TRIGGER a_tray_person_rule ON medicuria_nutrition.trays;
DROP TRIGGER a_substitution_person_rule ON medicuria_nutrition.substitutions;
DROP TRIGGER a_incident_person_rule ON medicuria_nutrition.delivery_incidents;
DROP FUNCTION medicuria_nutrition.stamp_tray_person_rule();
DROP FUNCTION medicuria_nutrition.stamp_substitution_person_rule();
DROP FUNCTION medicuria_nutrition.stamp_incident_person_rule();
DROP FUNCTION medicuria_nutrition.one_person_may(uuid,uuid,text);
ALTER TABLE medicuria_nutrition.trays DROP CONSTRAINT ack_independent;
DO $u$ BEGIN EXECUTE format('ALTER TABLE medicuria_nutrition.trays ADD CONSTRAINT ack_independent CHECK(acknowledged_by IS NULL OR acknowledged_by <> delivered_by OR acknowledged_at < %L::timestamptz)',clock_timestamp()); END $u$;
ALTER TABLE medicuria_nutrition.trays DROP COLUMN own_acknowledgement_allowed;
ALTER TABLE medicuria_nutrition.substitutions DROP CONSTRAINT subst_decider_independent;
DO $u$ BEGIN EXECUTE format('ALTER TABLE medicuria_nutrition.substitutions ADD CONSTRAINT subst_decider_independent CHECK(decided_by IS NULL OR decided_by <> proposed_by OR decided_at < %L::timestamptz)',clock_timestamp()); END $u$;
ALTER TABLE medicuria_nutrition.substitutions DROP COLUMN own_decision_allowed;
ALTER TABLE medicuria_nutrition.delivery_incidents DROP CONSTRAINT incident_resolver_independent, DROP COLUMN own_resolution_allowed;
COMMIT;
