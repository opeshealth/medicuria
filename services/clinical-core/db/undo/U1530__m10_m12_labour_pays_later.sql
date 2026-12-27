-- MEDICURIA U1530 - takes V1530 back. Run by a person, never by the migrator.
-- The function is again that of V1394, word for word. No row changes. Afterwards a woman in labour without a bed is asked to pay first again.
-- The reading right of billing on maternity_labours stays: it does no harm, and the later clinical__m19_capture.sql gives it too.
-- The migrator's list (medicuria_migrator.applied) still names V1530 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
CREATE OR REPLACE FUNCTION patient_pays_later(t uuid, f uuid, p uuid, ordered timestamptz DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE AS $later$
 SELECT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND b.released_at IS NULL)
  -- a newborn whose mother is in a bed now
  OR EXISTS (SELECT 1 FROM patient_provisional_reasons n JOIN bed_assignments b ON b.tenant_id = n.tenant_id AND b.facility_id = n.facility_id
     AND b.patient_id = n.mother_patient_id AND b.released_at IS NULL
    WHERE n.tenant_id = t AND n.facility_id = f AND n.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND n.reason = 'NEWBORN'
     AND n.recorded_at > (SELECT min(s.assigned_at) FROM bed_assignments s WHERE s.tenant_id = t AND s.facility_id = f AND s.encounter_id = b.encounter_id) - interval '28 days')
  OR patient_in_emergency(t, f, p, now())
  OR ordered IS NOT NULL AND patient_in_emergency(t, f, p, ordered)
$later$;
COMMIT;
