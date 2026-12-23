-- MEDICURIA V1388 - who is treated before paying (V1249): the triage mark, the newborn and the hospital's own day (23 December 2026). Additive.
-- Owner's rule: only emergencies and admitted patients are treated before payment, everybody else pays first. Three cases were missed:
--  1. A patient the triage nurse marked as an emergency (first look, escalation) while reception had registered an ordinary visit. The triage case is
--     encrypted, so each change of the mark is now also written to triage_emergency_changes, in the transaction of the triage step; it holds
--     references, yes or no and the time, never a clinical word. A queue ticket that says emergency counts too, which covers patients marked
--     before this file.
--  2. A newborn has no bed of its own: it is treated like its mother while she holds a bed. Only a record made as "newborn of this mother" during her
--     present stay, or at most 28 days (the newborn period) before it, so an older child of an admitted mother pays first.
--  3. "An ordinary visit on a later day ends the emergency" compares days of the hospital, no longer days of UTC. The caller says the hospital's time
--     zone in medicuria.zone, as operations does since V1327; without it the time zone of the database session applies.
-- The names and arguments of both functions stay, so their rights stay. The functions read the new table, so the two files belong together:
-- Apply R1388 straight after this file
-- Billing asks the same functions: run operations-core/db/source-authority/clinical__m19_capture.sql again after this file.
-- Rollback: restore both functions from V1249. The table may stay.
BEGIN;
CREATE TABLE triage_emergency_changes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 case_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision >= 1),   -- the revision of the triage case that made the change
 emergency boolean NOT NULL,                        -- true: marked as an emergency; false: the first look was corrected to "no emergency signs"
 recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (tenant_id, facility_id, patient_id, case_id, revision),
 FOREIGN KEY (tenant_id, facility_id, patient_id, case_id)
  REFERENCES medicuria_triage_secure_cases_quarantine (tenant_id, facility_id, patient_id, case_id)
);
COMMENT ON TABLE triage_emergency_changes IS 'When a triage case became an emergency and when that was withdrawn; read by patient_in_emergency (V1388). Append-only.';
CREATE FUNCTION triage_emergency_changes_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'triage emergency changes are append-only' USING ERRCODE = '23514';
END $guard$;
REVOKE ALL ON FUNCTION triage_emergency_changes_guard() FROM PUBLIC;
CREATE TRIGGER triage_emergency_changes_guard BEFORE UPDATE OR DELETE ON triage_emergency_changes FOR EACH ROW EXECUTE FUNCTION triage_emergency_changes_guard();
ALTER TABLE triage_emergency_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE triage_emergency_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON triage_emergency_changes FROM PUBLIC;

CREATE OR REPLACE FUNCTION patient_in_emergency(t uuid, f uuid, p uuid, moment timestamptz) RETURNS boolean LANGUAGE sql STABLE AS $emergency$
 SELECT EXISTS (SELECT 1 FROM (
    -- reception: the visit type, or the payment choice "pays later"
    SELECT a.recorded_at AS at, a.service_day AS day, q.triage_case_id AS case_id, q.encounter_id FROM consultation_arrivals a
     LEFT JOIN consultation_queue_entries q ON q.tenant_id = a.tenant_id AND q.facility_id = a.facility_id AND q.entry_id = a.entry_id
     WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = p AND a.state = 'REGISTERED'
      AND (a.visit_type IS NOT DISTINCT FROM 'EMERGENCY' OR a.payment_intent IS NOT DISTINCT FROM 'EMERGENCY_PAY_LATER')
    -- the emergency desk
    UNION ALL SELECT i.created_at, NULL::date, i.case_id, NULL::uuid FROM m03_emergency_intakes i WHERE i.tenant_id = t AND i.facility_id = f AND i.patient_id = p
    UNION ALL SELECT k.recorded_at, NULL::date, k.case_id, NULL::uuid FROM m03_emergency_known_arrivals k WHERE k.tenant_id = t AND k.facility_id = f AND k.patient_id = p
    -- the triage nurse, with or without a queue ticket; a mark that was withdrawn by this moment does not count
    UNION ALL SELECT m.recorded_at, NULL::date, m.case_id, NULL::uuid FROM triage_emergency_changes m
     WHERE m.tenant_id = t AND m.facility_id = f AND m.patient_id = p AND m.emergency
      AND NOT EXISTS (SELECT 1 FROM triage_emergency_changes w WHERE w.tenant_id = t AND w.facility_id = f AND w.patient_id = p AND w.case_id = m.case_id
       AND w.revision > m.revision AND NOT w.emergency AND w.recorded_at <= moment)
    -- the ticket in the doctor's queue says emergency
    UNION ALL SELECT q.queued_at, NULL::date, q.triage_case_id, q.encounter_id FROM consultation_queue_entries q
     WHERE q.tenant_id = t AND q.facility_id = f AND q.patient_id = p AND q.emergency) e
  WHERE e.at <= moment + interval '5 minutes'
   AND e.at > moment - make_interval(hours => COALESCE((SELECT (s.options->>'emergencyPaysLaterHours')::integer FROM consultation_arrival_settings s
     WHERE s.tenant_id = t AND s.facility_id = f ORDER BY s.version DESC LIMIT 1), 72))
   -- the latest outcome counts: a corrected one replaces the one before. An admission ends with the bed, below.
   AND COALESCE((SELECT o.code FROM emergency_case_events o WHERE o.tenant_id = t AND o.facility_id = f AND o.case_id = e.case_id AND o.kind = 'OUTCOME'
     AND o.recorded_at <= moment ORDER BY o.recorded_at DESC, o.event_id DESC LIMIT 1), 'ADMITTED') = 'ADMITTED'
   -- the confirmed end of the encounter, also when only the ticket of the same triage case names it
   AND NOT EXISTS (SELECT 1 FROM encounter_outcomes v WHERE v.tenant_id = t AND v.facility_id = f AND v.status = 'CONFIRMED' AND v.confirmed_at <= moment
     AND (v.encounter_id = e.encounter_id OR v.encounter_id IN (SELECT x.encounter_id FROM consultation_queue_entries x
      WHERE x.tenant_id = t AND x.facility_id = f AND x.patient_id = p AND x.triage_case_id = e.case_id)))
   AND NOT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = p AND b.assigned_at >= e.at
     AND b.release_reason = 'DISCHARGED' AND b.released_at <= moment)
   -- an ordinary visit on a later day of the hospital
   AND NOT EXISTS (SELECT 1 FROM consultation_arrivals a WHERE a.tenant_id = t AND a.facility_id = f AND a.patient_id = p AND a.state = 'REGISTERED'
     AND a.recorded_at <= moment
     AND a.service_day > COALESCE(e.day, (e.at AT TIME ZONE COALESCE(NULLIF(current_setting('medicuria.zone', true), ''), current_setting('TimeZone')))::date)
     AND a.visit_type IS DISTINCT FROM 'EMERGENCY' AND a.payment_intent IS DISTINCT FROM 'EMERGENCY_PAY_LATER'))
$emergency$;

CREATE OR REPLACE FUNCTION patient_pays_later(t uuid, f uuid, p uuid, ordered timestamptz DEFAULT NULL) RETURNS boolean LANGUAGE sql STABLE AS $later$
 SELECT EXISTS (SELECT 1 FROM bed_assignments b WHERE b.tenant_id = t AND b.facility_id = f AND b.patient_id = p AND b.released_at IS NULL)
  -- a newborn whose mother is in a bed now
  OR EXISTS (SELECT 1 FROM patient_provisional_reasons n JOIN bed_assignments b ON b.tenant_id = n.tenant_id AND b.facility_id = n.facility_id
     AND b.patient_id = n.mother_patient_id AND b.released_at IS NULL
    WHERE n.tenant_id = t AND n.facility_id = f AND n.patient_id = p AND n.reason = 'NEWBORN'
     AND n.recorded_at > (SELECT min(s.assigned_at) FROM bed_assignments s WHERE s.tenant_id = t AND s.facility_id = f AND s.encounter_id = b.encounter_id) - interval '28 days')
  OR patient_in_emergency(t, f, p, now())
  OR ordered IS NOT NULL AND patient_in_emergency(t, f, p, ordered)
$later$;

-- The new table is covered by the M39 cell write fence (V145), same idempotent attach call as V1249.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
