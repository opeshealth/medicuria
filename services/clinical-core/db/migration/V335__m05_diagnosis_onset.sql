-- MEDICURIA V335 - M05-S03 diagnosis onset date (UIUX v1.1 field list). Additive and optional; existing rows keep NULL (onset not recorded).
-- Onset is diagnosis content, so the V025 immutability guard is replaced with one that also covers it: a different onset needs a superseding row.
ALTER TABLE encounter_diagnoses ADD COLUMN onset_on date;

CREATE OR REPLACE FUNCTION encounter_diagnoses_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'diagnoses are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'ACTIVE' THEN RAISE EXCEPTION 'a closed diagnosis is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.diagnosis_id,NEW.command_id,NEW.encounter_id,NEW.patient_id,NEW.code_system,NEW.code,NEW.display,NEW.certainty,NEW.diagnosis_role,NEW.differential_of,NEW.source,NEW.supersedes_id,NEW.evidence_note_ref,NEW.recorded_by,NEW.recorded_at,NEW.onset_on)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.diagnosis_id,OLD.command_id,OLD.encounter_id,OLD.patient_id,OLD.code_system,OLD.code,OLD.display,OLD.certainty,OLD.diagnosis_role,OLD.differential_of,OLD.source,OLD.supersedes_id,OLD.evidence_note_ref,OLD.recorded_by,OLD.recorded_at,OLD.onset_on) THEN
  RAISE EXCEPTION 'diagnosis content is immutable; supersede it instead' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
