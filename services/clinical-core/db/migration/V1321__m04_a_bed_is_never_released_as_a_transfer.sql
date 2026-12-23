-- MEDICURIA V1321 - M04: a bed is not freed with the reason "Transferred", and "Assigned in error" asks billing once any care was given.
--  * A move to another bed is one command that frees the old bed and gives the new one. A patient sent to another hospital has the outcome
--    TRANSFERRED_OUT (V1240), which also stops the medicines and closes the visit. A bed freed as TRANSFERRED or BED_CHANGE without the new bed
--    of the same command is therefore refused, whatever the payment rule says.
--  * An urgent transfer goes without the cashier only with the outcome TRANSFERRED_OUT, which names the receiving hospital; a plain discharge waits.
--  * bed_stay_has_care (V1231) looked at ward rounds and the fluid balance only. It now also counts vital signs, notes, doses given, ward checks,
--    nursing tasks done, samples taken and images made since the patient was first put in a bed for this admission.
-- Nothing stored changes: both functions are read when a bed is freed. Grants of V1231/R1231 stay, because the functions are replaced in place.
-- Rollback: run the two function bodies of V1231 again.
BEGIN;
-- The history of the visit is readable only for the visit named in the transaction, so this function names it for the time of its own reading and
-- then puts back what was there. The row-level rules of every table stay in force.
CREATE OR REPLACE FUNCTION bed_stay_has_care(t uuid, f uuid, e uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE AS $care$
DECLARE
 who uuid;
 since timestamptz;
 old_patient text := coalesce(current_setting('app.patient_id', true), '');
 old_visit text := coalesce(current_setting('app.encounter_id', true), '');
 found_care boolean;
BEGIN
 IF EXISTS (SELECT 1 FROM ward_rounds r WHERE r.tenant_id = t AND r.facility_id = f AND r.encounter_id = e)
  OR EXISTS (SELECT 1 FROM adt_fluid_balance_entries b WHERE b.tenant_id = t AND b.facility_id = f AND b.encounter_id = e) THEN RETURN true; END IF;
 SELECT x.patient_id, x.assigned_at INTO who, since FROM bed_assignments x
  WHERE x.tenant_id = t AND x.facility_id = f AND x.encounter_id = e ORDER BY x.assigned_at LIMIT 1;
 IF who IS NULL THEN RETURN false; END IF;
 IF EXISTS (SELECT 1 FROM medication_dose_records d JOIN medication_orders o ON o.tenant_id = d.tenant_id AND o.facility_id = d.facility_id AND o.order_id = d.order_id
    WHERE d.tenant_id = t AND d.facility_id = f AND o.encounter_id = e AND d.outcome = 'ADMINISTERED' AND d.occurred_at >= since)
  OR EXISTS (SELECT 1 FROM nursing_ward_check_entries k WHERE k.tenant_id = t AND k.facility_id = f AND k.encounter_id = e AND k.recorded_at >= since)
  OR EXISTS (SELECT 1 FROM nursing_task_events v JOIN nursing_tasks n ON n.tenant_id = v.tenant_id AND n.facility_id = v.facility_id AND n.task_id = v.task_id
    WHERE v.tenant_id = t AND v.facility_id = f AND n.encounter_id = e AND v.event_type = 'PERFORMED' AND v.occurred_at >= since)
  OR EXISTS (SELECT 1 FROM lab_specimens s JOIN lab_orders l ON l.tenant_id = s.tenant_id AND l.facility_id = s.facility_id AND l.order_id = s.order_id
    WHERE s.tenant_id = t AND s.facility_id = f AND l.encounter_id = e AND s.collected_at >= since)
  OR EXISTS (SELECT 1 FROM imaging_acquisitions i JOIN imaging_requests q ON q.tenant_id = i.tenant_id AND q.facility_id = i.facility_id AND q.request_id = i.request_id
    WHERE i.tenant_id = t AND i.facility_id = f AND q.encounter_id = e AND i.performed_at >= since) THEN RETURN true; END IF;
 PERFORM set_config('app.patient_id', who::text, true), set_config('app.encounter_id', e::text, true);
 SELECT EXISTS (SELECT 1 FROM medicuria_longitudinal_events_quarantine h WHERE h.tenant_id = t AND h.facility_id = f AND h.patient_id = who AND h.encounter_id = e
   AND h.occurred_at >= since AND (h.action LIKE 'observation.capture%' OR h.action IN ('note.write_draft','note.set_section','note.sign'))) INTO found_care;
 PERFORM set_config('app.patient_id', old_patient, true), set_config('app.encounter_id', old_visit, true);
 RETURN found_care;
END $care$;

CREATE OR REPLACE FUNCTION bed_release_payment_checked() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 -- read at commit: a move first ends the old stay and then writes the new one, in one transaction
 IF NEW.release_reason IN ('TRANSFERRED','BED_CHANGE') THEN
  IF EXISTS (SELECT 1 FROM bed_assignments n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id
    AND n.command_id = NEW.release_command_id AND n.encounter_id = NEW.encounter_id) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'a transfer needs the new bed, or the outcome of a patient sent to another hospital' USING ERRCODE = '23514';
 END IF;
 IF NEW.discharge_payment_required IS NOT TRUE OR NEW.release_reason NOT IN ('DISCHARGED','ASSIGNED_IN_ERROR','DECEASED') THEN RETURN NULL; END IF;
 IF NEW.release_reason = 'DECEASED' THEN
  IF bed_stay_death_recorded(NEW.tenant_id, NEW.facility_id, NEW.encounter_id) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'record the death before the bed is freed' USING ERRCODE = '23514';
 END IF;
 IF NEW.release_reason = 'ASSIGNED_IN_ERROR' AND NOT bed_stay_has_care(NEW.tenant_id, NEW.facility_id, NEW.encounter_id) THEN RETURN NULL; END IF;
 IF EXISTS (SELECT 1 FROM discharge_payment_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id
   AND k.release_command_id = NEW.release_command_id AND k.encounter_id = NEW.encounter_id AND k.basis <> 'URGENT_TRANSFER') THEN RETURN NULL; END IF;
 RAISE EXCEPTION 'the bed of a patient who leaves is freed only after billing was asked' USING ERRCODE = '23514';
END $guard$;
COMMIT;
