-- MEDICURIA V1177 - M05 the writer's own documents with a document number, and M10 the doctor's report settings (2-doctor.html, "Clinical
-- documents" and "My reports").
--  (1) note_signature_worklist_index (V218, V513) also keeps who wrote each note, when it was first kept, and a document number. The number is
--      per hospital: 1, 2, 3 ... shown as DOC-1, DOC-2 ... The DATABASE gives it when the note is first kept, so nobody can choose or repeat it
--      and the previous version of the service keeps working. Notes already kept are numbered once here, oldest first. The author of an older
--      note is inside the encrypted case and cannot be read here: it is filled the next time that case is written, and until then the reads
--      fall back to the person who signed.
--  (2) nursing_doctor_report_settings: within how many minutes a released result should be reviewed ("Results reviewed on time") and the words
--      of "By when" in "Matters needing action". Append-only versions with author, time and reason, like V1153. Without a row the drawn
--      defaults apply. These are words and a target for a report: no clinical check reads them.
-- Additive. The runtime role's policies and grants are in R1177.
-- Rollback: drop the trigger, the function, the index, the constraints and the three columns; drop the settings table and its guard.
BEGIN;

ALTER TABLE note_signature_worklist_index ADD COLUMN author_id uuid;
ALTER TABLE note_signature_worklist_index ADD COLUMN first_written_at timestamptz;
ALTER TABLE note_signature_worklist_index ADD COLUMN document_number bigint;

-- Number the notes already kept. FORCE row-level security is lifted for the owner only, inside this transaction, and restored below (as V1158).
ALTER TABLE note_signature_worklist_index NO FORCE ROW LEVEL SECURITY;
UPDATE note_signature_worklist_index n SET document_number = q.n
  FROM (SELECT tenant_id, facility_id, note_id,
               row_number() OVER (PARTITION BY tenant_id, facility_id ORDER BY COALESCE(signed_at, updated_at), note_id) AS n
          FROM note_signature_worklist_index) q
 WHERE n.tenant_id = q.tenant_id AND n.facility_id = q.facility_id AND n.note_id = q.note_id;
ALTER TABLE note_signature_worklist_index FORCE ROW LEVEL SECURITY;

ALTER TABLE note_signature_worklist_index ALTER COLUMN document_number SET NOT NULL;
ALTER TABLE note_signature_worklist_index ADD CONSTRAINT note_signature_worklist_number_check CHECK (document_number >= 1);
CREATE UNIQUE INDEX note_signature_worklist_number_uq ON note_signature_worklist_index(tenant_id, facility_id, document_number);
CREATE INDEX note_signature_worklist_author ON note_signature_worklist_index(tenant_id, facility_id, author_id, patient_id);

-- The number of a note. The service writes this table with INSERT ... ON CONFLICT DO UPDATE, so this also runs for a note that is already
-- kept: it then takes its own number again and no lock. A new note takes the next one; one at a time per hospital, until its transaction ends.
CREATE FUNCTION note_signature_worklist_number() RETURNS trigger LANGUAGE plpgsql AS $number$
BEGIN
 SELECT n.document_number INTO NEW.document_number FROM note_signature_worklist_index n
  WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.note_id = NEW.note_id;
 IF FOUND THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('note_signature_worklist_number:' || NEW.tenant_id::text || ':' || NEW.facility_id::text, 0));
 SELECT COALESCE(max(n.document_number), 0) + 1 INTO NEW.document_number FROM note_signature_worklist_index n
  WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id;
 RETURN NEW;
END $number$;
REVOKE ALL ON FUNCTION note_signature_worklist_number() FROM PUBLIC;
CREATE TRIGGER note_signature_worklist_number BEFORE INSERT ON note_signature_worklist_index FOR EACH ROW EXECUTE FUNCTION note_signature_worklist_number();

-- A number, an author and a first time never change once they are written.
CREATE FUNCTION note_signature_worklist_keep() RETURNS trigger LANGUAGE plpgsql AS $keep$
BEGIN
 IF NEW.document_number IS DISTINCT FROM OLD.document_number
  OR (OLD.author_id IS NOT NULL AND NEW.author_id IS DISTINCT FROM OLD.author_id)
  OR (OLD.first_written_at IS NOT NULL AND NEW.first_written_at IS DISTINCT FROM OLD.first_written_at) THEN
  RAISE EXCEPTION 'the number, the author and the first time of a document never change' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $keep$;
REVOKE ALL ON FUNCTION note_signature_worklist_keep() FROM PUBLIC;
CREATE TRIGGER note_signature_worklist_keep BEFORE UPDATE ON note_signature_worklist_index FOR EACH ROW EXECUTE FUNCTION note_signature_worklist_keep();

CREATE TABLE nursing_doctor_report_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 review_target_minutes integer NOT NULL CHECK (review_target_minutes BETWEEN 5 AND 10080),
 critical_result_by text NOT NULL CHECK (critical_result_by IN ('AT_ONCE','TODAY','END_OF_SHIFT','HOSPITAL_POLICY')),
 overdue_task_by text NOT NULL CHECK (overdue_task_by IN ('AT_ONCE','TODAY','END_OF_SHIFT','HOSPITAL_POLICY')),
 unsigned_document_by text NOT NULL CHECK (unsigned_document_by IN ('AT_ONCE','TODAY','END_OF_SHIFT','HOSPITAL_POLICY')),
 open_consultation_by text NOT NULL CHECK (open_consultation_by IN ('AT_ONCE','TODAY','END_OF_SHIFT','HOSPITAL_POLICY')),
 incident_by text NOT NULL CHECK (incident_by IN ('AT_ONCE','TODAY','END_OF_SHIFT','HOSPITAL_POLICY')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION nursing_doctor_report_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'doctor report settings are append-only' USING ERRCODE = '23514';
END $guard$;
CREATE TRIGGER nursing_doctor_report_settings_guard BEFORE UPDATE OR DELETE ON nursing_doctor_report_settings FOR EACH ROW EXECUTE FUNCTION nursing_doctor_report_settings_guard();
ALTER TABLE nursing_doctor_report_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_doctor_report_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_doctor_report_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION nursing_doctor_report_settings_guard() FROM PUBLIC;

-- Attach the M39 cell write fence to the new table, as V218 does.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM public.m39_attach_cell_write_fence(); END IF;
END $fence$;

COMMIT;
