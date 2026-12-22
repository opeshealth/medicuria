-- MEDICURIA V1236 - M07/M08: an allergy recorded on a merged record counts for the record that was kept.
-- A merge (M01) only sets a pointer; no clinical row moves. The allergies of the closed record belong to the same person, so every check of the kept
-- record has to read them, and a reversal has to take them away again. Both follow from the pointer itself, so nothing is copied.
-- 1. patient_chart_records: the patient and every record merged into it, directly or through another merged record.
-- 2. patient_record_holder: the record that is in use for a patient id (itself, or the record it was merged into).
-- 3. medication_allergy_status answers HAS_ALLERGIES when any of those records holds an active allergy, whatever the kept record's own list says.
--    The service reads the same rows, so the reading kept with a prescription and the one the prescriber saw agree.
-- Works for merges approved before this migration too. The functions run with the caller's rights: row-level security still applies.
-- Rollback: restore medication_allergy_status from V1217, then drop the two functions (the service of this release needs them).
BEGIN;
CREATE FUNCTION patient_chart_records(p_patient uuid) RETURNS SETOF uuid LANGUAGE sql STABLE AS $f$
 WITH RECURSIVE r(id) AS (
  SELECT p_patient
  UNION
  SELECT m.patient_id FROM patient_master_index m JOIN r ON m.merged_into_patient_id = r.id
 )
 SELECT id FROM r
$f$;
REVOKE ALL ON FUNCTION patient_chart_records(uuid) FROM PUBLIC;

CREATE FUNCTION patient_record_holder(p_patient uuid) RETURNS uuid LANGUAGE sql STABLE AS $f$
 WITH RECURSIVE r(id, next) AS (
  SELECT m.patient_id, m.merged_into_patient_id FROM patient_master_index m WHERE m.patient_id = p_patient
  UNION
  SELECT m.patient_id, m.merged_into_patient_id FROM patient_master_index m JOIN r ON m.patient_id = r.next
 )
 SELECT COALESCE((SELECT id FROM r WHERE next IS NULL LIMIT 1), p_patient)
$f$;
REVOKE ALL ON FUNCTION patient_record_holder(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION medication_allergy_status(p_tenant uuid, p_patient uuid) RETURNS text LANGUAGE sql STABLE AS $f$
 SELECT CASE WHEN EXISTS (
   SELECT 1 FROM allergy_intolerance_versions v
    WHERE v.tenant_id = p_tenant AND v.patient_id <> p_patient AND v.patient_id IN (SELECT patient_chart_records(p_patient))
      AND COALESCE(v.clinical_status, 'active') = 'active' AND v.verification_status NOT IN ('refuted', 'entered-in-error')
      AND v.version = (SELECT max(m.version) FROM allergy_intolerance_versions m
                        WHERE m.tenant_id = v.tenant_id AND m.facility_id = v.facility_id AND m.allergy_id = v.allergy_id))
  THEN 'HAS_ALLERGIES'
  ELSE COALESCE((SELECT s.assessment_state FROM allergy_list_state s WHERE s.tenant_id = p_tenant AND s.patient_id = p_patient), 'NOT_ASSESSED') END
$f$;
COMMIT;
