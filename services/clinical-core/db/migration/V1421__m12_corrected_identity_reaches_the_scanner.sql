-- MEDICURIA V1421 (clinical-core) - a corrected name, birth date or sex is sent to the scanner worklist again.
-- The scanner kept the identity of the booking, so the radiographer compared the patient with the old name. The correction itself now marks every
-- waiting entry of that patient as changed, in the same transaction; the existing worklist worker (V189) sends it and tries again after a failure.
BEGIN;
CREATE FUNCTION imaging_worklist_identity_changed() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $f$
BEGIN
 UPDATE imaging_worklist_entries w SET revision = w.revision + 1, updated_at = clock_timestamp()
  WHERE w.tenant_id = NEW.tenant_id AND w.wanted = 'PRESENT' AND EXISTS (SELECT 1 FROM imaging_requests r
   WHERE r.tenant_id = w.tenant_id AND r.facility_id = w.facility_id AND r.request_id = w.request_id AND r.patient_id = NEW.patient_id);
 RETURN NULL;
END
$f$;
CREATE TRIGGER imaging_worklist_identity_changed AFTER UPDATE ON patient_registration_demographics FOR EACH ROW
 WHEN (ROW(OLD.legal_name, OLD.date_of_birth, OLD.administrative_sex) IS DISTINCT FROM ROW(NEW.legal_name, NEW.date_of_birth, NEW.administrative_sex))
 EXECUTE FUNCTION imaging_worklist_identity_changed();
COMMIT;
