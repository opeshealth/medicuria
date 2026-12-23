-- MEDICURIA V1394 - who is treated before paying (V1249, V1388): the records of one person count together (23 December 2026). Additive.
-- A merge (M01) only sets a pointer: the bed, the arrival and the emergency mark keep the record they were written on, and new orders use the record that
-- was kept. The rule compared one id, so an admitted or emergency patient whose records were merged had to pay first. Both functions now read every record
-- of the person (patient_chart_records and patient_record_holder, V1236), whichever of them the order names. Following the pointer means that a reversed
-- merge takes the effect away again. Nothing else of the rule changes; names and arguments stay, so the rights stay.
-- The clinical runtime may already run the two chart functions (R1236). Billing's reader needs them and three columns of patient_master_index:
-- run operations-core/db/source-authority/clinical__m19_capture.sql again after this file.
-- Rollback: restore both functions from V1388.
BEGIN;
CREATE OR REPLACE FUNCTION patient_in_emergency(t uuid, f uuid, p uuid, moment timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $emergency$
 SELECT EXISTS (SELECT 1 FROM (
    -- reception: the visit type, or the payment choice "pays later"
    SELECT a.recorded_at AS at, a.service_day AS day, q.triage_case_id AS case_id, q.encounter_id FROM consultation_arrivals a
     LEFT JOIN consultation_queue_entries q ON q.tenant_id = a.tenant_id AND q.facility_id = a.facility_id AND q.entry_id = a.entry_id
     WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND a.state = 'REGISTERED'
      AND (a.visit_type IS NOT DISTINCT FROM 'EMERGENCY' OR a.payment_intent IS NOT DISTINCT FROM 'EMERGENCY_PAY_LATER')
    -- the emergency desk
    UNION ALL SELECT i.created_at, NULL::date, i.case_id, NULL::uuid FROM m03_emergency_intakes i WHERE i.tenant_id = t AND i.facility_id = f AND i.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p))))
    UNION ALL SELECT k.recorded_at, NULL::date, k.case_id, NULL::uuid FROM m03_emergency_known_arrivals k WHERE k.tenant_id = t AND k.facility_id = f AND k.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p))))
    -- the triage nurse, with or without a queue ticket; a mark that was withdrawn by this moment does not count
    UNION ALL SELECT m.recorded_at, NULL::date, m.case_id, NULL::uuid FROM triage_emergency_changes m
     WHERE m.tenant_id = t AND m.facility_id = f AND m.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND m.emergency
      AND NOT EXISTS (SELECT 1 FROM triage_emergency_changes w WHERE w.tenant_id = t AND w.facility_id = f AND w.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND w.case_id = m.case_id
       AND w.revision > m.revision AND NOT w.emergency AND w.recorded_at <= moment)
    -- the ticket in the doctor's queue says emergency
    UNION ALL SELECT q.queued_at, NULL::date, q.triage_case_id, q.encounter_id FROM consultation_queue_entries q
     WHERE q.tenant_id = t AND q.facility_id = f AND q.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND q.emergency) e
  WHERE e.at <= moment + interval '5 minutes'
   AND e.at > moment - make_interval(hours => COALESCE((SELECT (s.options->>'emergencyPaysLaterHours')::integer FROM consultation_arrival_settings s
     WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), 72))
   -- the latest outcome counts: a corrected one replaces the one before. An admission ends with the bed, below.
   AND COALESCE((SELECT o.code FROM emergency_case_events o WHERE o.tenant_id = t AND o.facility_id = f AND o.case_id = e.case_id AND o.kind = 'OUTCOME'
     AND o.recorded_at <= moment ORDER BY o.recorded_at DESC, o.event_id DESC LIMIT 1), 'ADMITTED') = 'ADMITTED'
   -- the confirmed end of the encounter, also when only the ticket of the same triage case names it
   AND NOT EXISTS (SELECT 1 FROM encounter_outcomes v WHERE v.tenant_id = t AND v.facility_id = f AND v.status = 'CONFIRMED' AND v.confirmed_at <= moment
     AND (v.encounter_id = e.encounter_id OR v.encounter_id IN (SELECT x.encounter_id FROM consultation_queue_entries x
      WHERE x.tenant_id = t AND x.facility_id = f AND x.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND x.triage_case_id = e.case_id)))
   AND NOT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND b.assigned_at >= e.at
     AND b.release_reason = 'DISCHARGED' AND b.released_at <= moment)
   -- an ordinary visit on a later day of the hospital
   AND NOT EXISTS (SELECT 1 FROM consultation_arrivals a WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND a.state = 'REGISTERED'
     AND a.recorded_at <= moment
     AND a.service_day > COALESCE(e.day, (e.at AT TIME ZONE COALESCE(NULLIF(current_setting('medicuria.zone', true), ''), current_setting('TimeZone')))::date)
     AND a.visit_type IS DISTINCT FROM 'EMERGENCY' AND a.payment_intent IS DISTINCT FROM 'EMERGENCY_PAY_LATER'))
$emergency$;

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
