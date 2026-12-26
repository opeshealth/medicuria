-- MEDICURIA V1530 - a woman in labour and her newborn are treated first and pay later (26 December 2026). Additive.
-- The rule (V1394) knew a bed, an emergency arrival and the newborn of a mother in a bed. A woman who gave birth before the admissions desk gave her a bed had
-- to pay before her tests, medicines and theatre, and so had her baby. Now an open labour (maternity_labours) counts, and what was ordered during it keeps
-- counting afterwards. The newborn counts while the labour is open and for the hours the hospital set for emergencies (emergencyPaysLaterHours, 72 by
-- default) after the birth. A labour that was closed without a birth here gives nothing to anybody.
-- Everything else of patient_pays_later is V1394, word for word. Name and arguments stay, so the rights stay. No row changes.
-- Billing's reader runs the same function: it receives six columns of maternity_labours here (references, state and times), so that billing works on between
-- this file and the next run of operations-core/db/source-authority/clinical__m19_capture.sql, which grants the same.
-- Undo: undo/U1530__m10_m12_labour_pays_later.sql
BEGIN;
CREATE OR REPLACE FUNCTION patient_pays_later(t uuid, f uuid, p uuid, ordered timestamptz DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE AS $later$
 SELECT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND b.released_at IS NULL)
  -- a newborn whose mother is in a bed now
  OR EXISTS (SELECT 1 FROM patient_provisional_reasons n JOIN bed_assignments b ON b.tenant_id = n.tenant_id AND b.facility_id = n.facility_id
     AND b.patient_id = n.mother_patient_id AND b.released_at IS NULL
    WHERE n.tenant_id = t AND n.facility_id = f AND n.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND n.reason = 'NEWBORN'
     AND n.recorded_at > (SELECT min(s.assigned_at) FROM bed_assignments s WHERE s.tenant_id = t AND s.facility_id = f AND s.encounter_id = b.encounter_id) - interval '28 days')
  -- a woman in labour: now, or when the order was written
  OR EXISTS (SELECT 1 FROM maternity_labours l WHERE l.tenant_id = t AND l.facility_id = f AND l.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p))))
     AND (l.state = 'ACTIVE' OR ordered IS NOT NULL AND ordered >= l.started_at AND ordered <= l.closed_at))
  -- her newborn: while the labour is open (a twin is still to come) and for the hours an emergency pays later after it ended
  OR EXISTS (SELECT 1 FROM patient_provisional_reasons n JOIN maternity_labours l ON l.tenant_id = n.tenant_id AND l.facility_id = n.facility_id
     AND l.patient_id = n.mother_patient_id AND l.started_at <= n.recorded_at
    WHERE n.tenant_id = t AND n.facility_id = f AND n.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND n.reason = 'NEWBORN'
     AND (l.state = 'ACTIVE' OR l.state = 'DELIVERED' AND LEAST(now(), COALESCE(ordered, now())) < l.closed_at + make_interval(hours => COALESCE((SELECT (s.options->>'emergencyPaysLaterHours')::integer
      FROM consultation_arrival_settings s WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), 72))))
  OR patient_in_emergency(t, f, p, now())
  OR ordered IS NOT NULL AND patient_in_emergency(t, f, p, ordered)
$later$;
DO $reader$
BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medicuria_m19_capture_reader') THEN
  GRANT SELECT (tenant_id,facility_id,patient_id,started_at,state,closed_at) ON maternity_labours TO medicuria_m19_capture_reader;
  DROP POLICY IF EXISTS m19_capture_read ON maternity_labours;
  CREATE POLICY m19_capture_read ON maternity_labours FOR SELECT TO medicuria_m19_capture_reader
   USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
 END IF;
END $reader$;
COMMIT;
