-- MEDICURIA V1393 - M01, M04: the death mark (V1241) follows what the hospital recorded, and the ward may release an unpaid patient at night (23 December 2026).
--  1. A corrected emergency death lifts the mark. Until now the outcome of the case was corrected, but the living patient stayed marked: no new
--     order and no dose, until the records office took the mark back. The new outcome now adds the revision CORRECTED in its own transaction; the row of
--     the death stays, and V1280 writes the audit record. The mark stays while another record of the death stands (a signed
--     confirmation, a confirmed outcome of a stay), and when the records office wrote it: those are corrected by the records office.
--  2. A bed freed as DECEASED writes the mark, when no death was recorded before (possible where the hospital does not wait for the cashier).
--  3. discharge_payment_checks takes the ground NIGHT_RELEASE. Billing says whether it is night (its hours are settings of M19); the reason is compulsory
--     and the debt stays owed.
--  4. Marks that V1241 wrote for an emergency death that had been corrected before are lifted now.
-- The earlier service keeps running: it writes the same rows, and never the new ground. The right to run the new function: R1393.
-- Apply R1393 straight after this file: the first corrected outcome needs it.
-- Rollback: services/clinical-core/db/undo/U1393 (what was recorded stays).
BEGIN;
ALTER TABLE patient_death_marks DROP CONSTRAINT patient_death_marks_source_check,
 ADD CONSTRAINT patient_death_marks_source_check CHECK (source IN ('DEATH_CONFIRMATION','STAY_OUTCOME','EMERGENCY_OUTCOME','RECORDS','BED_RELEASE'));
ALTER TABLE patient_death_marks DROP CONSTRAINT patient_death_marks_corrected_by_records,
 ADD CONSTRAINT patient_death_marks_corrected_by_records CHECK (state <> 'CORRECTED' OR source = 'RECORDS' OR (source = 'EMERGENCY_OUTCOME' AND reason IS NOT NULL));

-- Whether the mark in force of this patient rests only on the emergency case k, whose outcome is no longer a death.
CREATE FUNCTION patient_death_rests_on_case(t uuid, f uuid, p uuid, k uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $rests$
 SELECT EXISTS (SELECT 1 FROM (SELECT m.* FROM patient_death_marks m WHERE m.tenant_id = t AND m.patient_id = p ORDER BY m.revision DESC LIMIT 1) last
   JOIN emergency_case_events e ON e.tenant_id = last.tenant_id AND e.facility_id = last.facility_id AND e.event_id = last.source_id
   WHERE last.state = 'DECEASED' AND last.source = 'EMERGENCY_OUTCOME' AND e.case_id = k)
  -- a signed death counts unless a mark was corrected after it, as everywhere (DeathMarks.correctedSince)
  AND NOT EXISTS (SELECT 1 FROM death_confirmations d WHERE d.tenant_id = t AND d.facility_id = f AND d.patient_id = p AND NOT EXISTS
   (SELECT 1 FROM patient_death_marks c WHERE c.tenant_id = t AND c.patient_id = p AND c.state = 'CORRECTED' AND c.recorded_at >= d.confirmed_at))
  AND NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id = t AND o.facility_id = f AND o.patient_id = p AND o.outcome = 'DECEASED' AND o.status = 'CONFIRMED' AND NOT EXISTS
   (SELECT 1 FROM patient_death_marks c WHERE c.tenant_id = t AND c.patient_id = p AND c.state = 'CORRECTED' AND c.recorded_at >= o.confirmed_at))
  -- another emergency case of the patient that still ends in a confirmed death
  AND NOT EXISTS (SELECT 1 FROM emergency_case_events x WHERE x.tenant_id = t AND x.facility_id = f AND x.patient_id = p AND x.case_id <> k
   AND x.kind = 'OUTCOME_CONFIRMED' AND x.code IN ('DECEASED','DEAD_ON_ARRIVAL')
   AND NOT EXISTS (SELECT 1 FROM emergency_case_events y WHERE y.tenant_id = t AND y.facility_id = f AND y.case_id = x.case_id AND y.kind = 'OUTCOME' AND y.recorded_at > x.recorded_at)
   AND NOT EXISTS (SELECT 1 FROM patient_death_marks c WHERE c.tenant_id = t AND c.patient_id = p AND c.state = 'CORRECTED' AND c.recorded_at >= x.recorded_at))
$rests$;
REVOKE ALL ON FUNCTION patient_death_rests_on_case(uuid, uuid, uuid, uuid) FROM PUBLIC;

-- The new outcome is enough, without waiting for its confirmation: from then on no confirmed death is left on the case, and a living patient must
-- not stay without medicines.
CREATE FUNCTION patient_death_lifted_by_emergency() RETURNS trigger LANGUAGE plpgsql AS $lift$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('patient-death|' || NEW.tenant_id || '|' || NEW.patient_id, 0));
 IF patient_death_rests_on_case(NEW.tenant_id, NEW.facility_id, NEW.patient_id, NEW.case_id) THEN
  INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at)
  SELECT NEW.tenant_id,NEW.facility_id,NEW.patient_id,max(m.revision)+1,'CORRECTED','EMERGENCY_OUTCOME',NEW.event_id,'Emergency outcome corrected: ' || NEW.code,NEW.recorded_at,NEW.recorded_by,NEW.recorded_at
   FROM patient_death_marks m WHERE m.tenant_id = NEW.tenant_id AND m.patient_id = NEW.patient_id;
 END IF;
 RETURN NULL;
END $lift$;
REVOKE ALL ON FUNCTION patient_death_lifted_by_emergency() FROM PUBLIC;
CREATE TRIGGER patient_death_lifted_by_emergency AFTER INSERT ON emergency_case_events FOR EACH ROW
 WHEN (NEW.kind = 'OUTCOME' AND NEW.code NOT IN ('DECEASED','DEAD_ON_ARRIVAL')) EXECUTE FUNCTION patient_death_lifted_by_emergency();
CREATE FUNCTION patient_death_from_bed_release() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN PERFORM patient_mark_deceased(NEW.tenant_id,NEW.facility_id,NEW.patient_id,'BED_RELEASE',NEW.assignment_id,NEW.released_at,NEW.released_by); RETURN NULL; END $t$;
REVOKE ALL ON FUNCTION patient_death_from_bed_release() FROM PUBLIC;
CREATE TRIGGER patient_death_from_bed_release AFTER UPDATE ON bed_assignments FOR EACH ROW
 WHEN (OLD.released_at IS NULL AND NEW.released_at IS NOT NULL AND NEW.release_reason = 'DECEASED') EXECUTE FUNCTION patient_death_from_bed_release();

ALTER TABLE discharge_payment_checks DROP CONSTRAINT discharge_payment_checks_basis_check,
 ADD CONSTRAINT discharge_payment_checks_basis_check CHECK (basis IN ('CLEARED','BILLING_SILENT','URGENT_TRANSFER','NIGHT_RELEASE'));
-- What billing said that night is kept beside the reason.
ALTER TABLE discharge_payment_checks ADD CONSTRAINT discharge_payment_checks_night CHECK (basis <> 'NIGHT_RELEASE' OR (billing_state IS NOT NULL AND reason IS NOT NULL));

-- 4. Named by the person who recorded the later outcome. Each one also tells scheduling, like any mark that is taken back.
INSERT INTO patient_death_marks (tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at)
SELECT last.tenant_id,last.facility_id,last.patient_id,last.revision+1,'CORRECTED','EMERGENCY_OUTCOME',now_is.event_id,'Emergency outcome corrected: ' || now_is.code,now_is.recorded_at,now_is.recorded_by,now()
 FROM (SELECT DISTINCT ON (m.tenant_id, m.patient_id) m.* FROM patient_death_marks m ORDER BY m.tenant_id, m.patient_id, m.revision DESC) last
 JOIN emergency_case_events e ON e.tenant_id = last.tenant_id AND e.facility_id = last.facility_id AND e.event_id = last.source_id
 JOIN LATERAL (SELECT o.event_id,o.code,o.recorded_at,o.recorded_by FROM emergency_case_events o WHERE o.tenant_id = e.tenant_id AND o.facility_id = e.facility_id AND o.case_id = e.case_id
   AND o.kind = 'OUTCOME' ORDER BY o.recorded_at DESC, o.event_id DESC LIMIT 1) now_is ON true
 WHERE last.state = 'DECEASED' AND last.source = 'EMERGENCY_OUTCOME' AND now_is.code NOT IN ('DECEASED','DEAD_ON_ARRIVAL')
  AND patient_death_rests_on_case(last.tenant_id, last.facility_id, last.patient_id, e.case_id);
COMMIT;
