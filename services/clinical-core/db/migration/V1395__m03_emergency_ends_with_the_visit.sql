-- MEDICURIA V1395 - an emergency that pays later ends with its visit (follows V1394, whose reading of merged records is kept; 23 December 2026). Additive: one function is replaced.
--  1. A patient who comes back to the doctor, or whom the doctor sends on, gets a new ticket that repeats the emergency mark. It started the hours again,
--     up to 30 days after the emergency. Only the first ticket of the visit counts now.
--  2. After the doctor finished the consultation the patient went on paying later for up to 72 hours. It now ends some hours after the finish (arrival
--     setting emergencyEndsAfterFinishHours, 12 unless changed: a night). What was ordered before that keeps the rule, an admitted patient never waits,
--     and a patient the emergency file still has is not touched.
--  3. The triage case opened from an arrival has the arrival's id, so the outcome of that case also ends an emergency that reception registered.
-- Name and arguments stay, so the rights stay. The billing reader needs two more columns; they are given here too, so that it never asks without them
-- (operations-core/db/source-authority/clinical__m19_capture.sql holds the same lines for a new installation).
-- Rollback: restore patient_in_emergency from V1394. The two column rights may stay.
BEGIN;
DO $reader$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'medicuria_m19_capture_reader') THEN
  GRANT SELECT (ended_at, return_of) ON consultation_queue_entries TO medicuria_m19_capture_reader;
 END IF;
END $reader$;
CREATE OR REPLACE FUNCTION patient_in_emergency(t uuid, f uuid, p uuid, moment timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $emergency$
 SELECT EXISTS (SELECT 1 FROM (
    -- reception: the visit type, or the payment choice "pays later"
    SELECT a.recorded_at AS at, a.service_day AS day, COALESCE(q.triage_case_id, a.arrival_id) AS case_id, q.encounter_id FROM consultation_arrivals a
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
    -- the first ticket in the doctor's queue says emergency; one for coming back or for being sent on only repeats the mark of the ticket before
    UNION ALL SELECT q.queued_at, NULL::date, q.triage_case_id, q.encounter_id FROM consultation_queue_entries q
     WHERE q.tenant_id = t AND q.facility_id = f AND q.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND q.emergency AND q.return_of IS NULL) e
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
   -- the doctor finished the consultation and nothing followed within the hospital's hours. A patient the emergency file still has (treatment,
   -- observation, an outcome) stays an emergency until the outcome above or the longest time.
   AND (EXISTS (SELECT 1 FROM emergency_case_events s WHERE s.tenant_id = t AND s.facility_id = f AND s.case_id = e.case_id
      AND s.kind IN ('STAGE', 'OBS_BED', 'OBS_REVIEW', 'OUTCOME') AND s.recorded_at <= moment)
    OR NOT EXISTS (SELECT 1 FROM consultation_queue_entries x
      CROSS JOIN LATERAL (SELECT make_interval(hours => COALESCE((SELECT (s.options->>'emergencyEndsAfterFinishHours')::integer FROM consultation_arrival_settings s
       WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), 12)) AS wait) h
     WHERE x.tenant_id = t AND x.facility_id = f AND x.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND x.state = 'COMPLETED' AND x.ended_at >= e.at AND x.ended_at + h.wait <= moment
      AND (x.triage_case_id = e.case_id OR x.encounter_id = e.encounter_id)
      AND NOT EXISTS (SELECT 1 FROM consultation_queue_entries y WHERE y.tenant_id = t AND y.facility_id = f AND y.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND y.state <> 'REMOVED'
       AND (y.triage_case_id = e.case_id OR y.encounter_id = e.encounter_id)
       AND y.queued_at < x.ended_at + h.wait AND (y.ended_at IS NULL OR y.ended_at > x.ended_at))))
   -- an ordinary visit on a later day of the hospital
   AND NOT EXISTS (SELECT 1 FROM consultation_arrivals a WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = ANY (ARRAY(SELECT patient_chart_records(patient_record_holder(p)))) AND a.state = 'REGISTERED'
     AND a.recorded_at <= moment
     AND a.service_day > COALESCE(e.day, (e.at AT TIME ZONE COALESCE(NULLIF(current_setting('medicuria.zone', true), ''), current_setting('TimeZone')))::date)
     AND a.visit_type IS DISTINCT FROM 'EMERGENCY' AND a.payment_intent IS DISTINCT FROM 'EMERGENCY_PAY_LATER'))
$emergency$;
COMMIT;
