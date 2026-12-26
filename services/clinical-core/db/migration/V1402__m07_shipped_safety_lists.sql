-- MEDICURIA V1402 - M07/M08: two technical lists come with Medicuria, so that allergies and prescriptions work from the first day.
-- V051 shipped empty: until two people had approved the list of required safety information and the accepted allergy names, no allergy, no prescription
-- and no dose could be recorded. Neither list holds a clinical limit: the first names the safety information the services themselves write, the second
-- says which allergy names are accepted (every list the hospital published in Medicuria, among them its medicines, and an allergy written in words).
-- The hospital's own approved list always comes first; what is shipped counts only while none is ACTIVE. It is no row, so it stands in nobody's name.
-- Version 1000000 marks it in the log, so it is never mistaken for a version the hospital approved. Nothing is allowed that was refused for a clinical
-- reason: a patient whose allergies were not asked is still "not assessed". Grants: R1402. Undo: U1402. Apply with R1402 before the clinical service.
BEGIN;
CREATE FUNCTION safety_shipped_config(p_kind text) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $f$
 SELECT CASE p_kind
  WHEN 'SAFETY_INPUT_REGISTRY' THEN '{"inputs":[
   {"inputId":"m07.allergy_status","sourceModule":"M07","sourceField":"allergy_list.state","affectsDecisions":["prescribing_check","dose_administration_check"],"freshnessRuleRef":null,"asyncAllowed":false},
   {"inputId":"medication.active_orders","sourceModule":"M08","sourceField":"medication_order.status","affectsDecisions":["prescribing_check","dose_administration_check"],"freshnessRuleRef":null,"asyncAllowed":false},
   {"inputId":"medication.reconciled_history","sourceModule":"M08","sourceField":"medication_reconciliation.status","affectsDecisions":["prescribing_check"],"freshnessRuleRef":null,"asyncAllowed":false},
   {"inputId":"m09.dose_event","sourceModule":"M09","sourceField":"medication_dose.outcome","affectsDecisions":["dose_administration_check"],"freshnessRuleRef":null,"asyncAllowed":false}]}'::jsonb
  WHEN 'M07_TERMINOLOGY_BINDINGS' THEN '{"substanceSystems":["urn:medicuria:*"],"manifestationSystems":["urn:medicuria:*"],"allowUncodedSubstance":true}'::jsonb
 END $f$;
REVOKE ALL ON FUNCTION safety_shipped_config(text) FROM PUBLIC;
-- V051's guard, with the shipped list as the second way: only its own version, and only while the hospital has no list in force.
CREATE OR REPLACE FUNCTION safety_revision_log_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE i text; own boolean; wanted jsonb;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the safety revision log is append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM patient_safety_state s WHERE s.tenant_id = NEW.tenant_id AND s.patient_id = NEW.patient_id AND s.safety_revision = NEW.safety_revision
                AND s.last_writer_module = NEW.writer_module AND s.last_writer_command_id = NEW.command_id) THEN
  RAISE EXCEPTION 'a revision-log row is only written together with the revision it describes' USING ERRCODE = '23514';
 END IF;
 own := EXISTS (SELECT 1 FROM safety_governed_config g WHERE g.tenant_id = NEW.tenant_id AND g.config_kind = 'SAFETY_INPUT_REGISTRY' AND g.status = 'ACTIVE');
 FOREACH i IN ARRAY NEW.registry_input_ids LOOP
  wanted := jsonb_build_array(jsonb_build_object('inputId', i, 'sourceModule', NEW.writer_module));
  IF own THEN
   IF NOT EXISTS (SELECT 1 FROM safety_governed_config g WHERE g.tenant_id = NEW.tenant_id AND g.config_kind = 'SAFETY_INPUT_REGISTRY'
                  AND g.config_version = NEW.registry_version AND g.status = 'ACTIVE' AND g.payload -> 'inputs' @> wanted) THEN
    RAISE EXCEPTION 'input % is not registered for module % in the active registry version', i, NEW.writer_module USING ERRCODE = '23514';
   END IF;
  ELSIF NEW.registry_version <> 1000000 OR NOT (safety_shipped_config('SAFETY_INPUT_REGISTRY') -> 'inputs' @> wanted) THEN
   RAISE EXCEPTION 'input % is not registered for module % in the active registry version', i, NEW.writer_module USING ERRCODE = '23514';
  END IF;
 END LOOP;
 RETURN NEW;
END
$guard$;
COMMIT;
