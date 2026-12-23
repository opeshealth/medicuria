-- MEDICURIA V1361 (M05, additive): which edition of the code list a diagnosis was chosen from, for example the version label of the hospital's
-- own ICD-10 list. The meaning of a code can change between editions, so the label is kept with the diagnosis (FHIR R4 Coding.version).
-- Existing rows keep NULL: their edition was never recorded and is not guessed. NULL is also written when a code was typed by hand and is not
-- on the hospital's list. The edition is diagnosis content: the V025/V335 immutability guard is replaced with one that also covers it.
BEGIN;
ALTER TABLE encounter_diagnoses ADD COLUMN code_version text CHECK (code_version IS NULL OR length(btrim(code_version)) BETWEEN 1 AND 80);

CREATE OR REPLACE FUNCTION encounter_diagnoses_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'diagnoses are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'ACTIVE' THEN RAISE EXCEPTION 'a closed diagnosis is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' OR
    ROW(NEW.tenant_id,NEW.facility_id,NEW.diagnosis_id,NEW.command_id,NEW.encounter_id,NEW.patient_id,NEW.code_system,NEW.code,NEW.display,NEW.certainty,NEW.diagnosis_role,NEW.differential_of,NEW.source,NEW.supersedes_id,NEW.evidence_note_ref,NEW.recorded_by,NEW.recorded_at,NEW.onset_on,NEW.code_version)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.diagnosis_id,OLD.command_id,OLD.encounter_id,OLD.patient_id,OLD.code_system,OLD.code,OLD.display,OLD.certainty,OLD.diagnosis_role,OLD.differential_of,OLD.source,OLD.supersedes_id,OLD.evidence_note_ref,OLD.recorded_by,OLD.recorded_at,OLD.onset_on,OLD.code_version) THEN
  RAISE EXCEPTION 'diagnosis content is immutable; supersede it instead' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
COMMIT;
