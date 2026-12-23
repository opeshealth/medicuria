-- MEDICURIA V1239 - M04: a patient has one signed death in force (review of 22 December 2026).
-- A second signature for the same patient is refused by the database, whichever page or visit it comes from. After the records office has taken the death
-- mark back (V1241, state CORRECTED), a death can be signed again. Existing rows are not touched. No new grant, so there is no overlay R1239.
-- The function body reads patient_death_marks (V1241) when it runs: apply V1239 and V1241 in the same release, before the clinical service.
-- Rollback: DROP TRIGGER death_confirmations_one_per_patient ON death_confirmations; DROP FUNCTION death_confirmations_one_per_patient();
BEGIN;
CREATE FUNCTION death_confirmations_one_per_patient() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $t$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('death:'||NEW.tenant_id||':'||NEW.patient_id,0));
 IF EXISTS (SELECT 1 FROM death_confirmations d WHERE d.tenant_id=NEW.tenant_id AND d.facility_id=NEW.facility_id AND d.patient_id=NEW.patient_id
   AND NOT EXISTS (SELECT 1 FROM patient_death_marks k WHERE k.tenant_id=d.tenant_id AND k.patient_id=d.patient_id AND k.state='CORRECTED' AND k.recorded_at>=d.confirmed_at)) THEN
  RAISE EXCEPTION 'death_already_recorded' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
REVOKE ALL ON FUNCTION death_confirmations_one_per_patient() FROM PUBLIC;
CREATE TRIGGER death_confirmations_one_per_patient BEFORE INSERT ON death_confirmations
 FOR EACH ROW EXECUTE FUNCTION death_confirmations_one_per_patient();
COMMIT;
