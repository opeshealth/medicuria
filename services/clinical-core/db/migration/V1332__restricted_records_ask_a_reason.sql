-- MEDICURIA V1332 - Restricted records: the privacy officer marks a patient's record, and whoever opens it is asked for a reason (23 December 2026).
-- restricted_record_marks: append-only versions per patient; the latest one is in force (restricted true or false). A record without a mark is read as before.
-- restricted_record_openings: append-only. reason_code set: the person said why; it holds for the hours of the setting. reason_code empty: the record was opened by a
--   screen or service that cannot ask; the reading was given, and the privacy officer sees that no reason was asked.
-- restricted_record_settings: append-only versions per facility: whether a reason is asked (default true) and how many hours one reason lasts (default 12, 1 to 168).
-- Nobody is refused by this: a doctor states a reason and the reading goes on. Emergency access (identity service) is not touched.
-- Grants and policies: R1332. Apply before the clinical service of the same release; the earlier service keeps working.
BEGIN;
CREATE TABLE restricted_record_marks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 version integer NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 restricted boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 note text CHECK (length(btrim(note)) BETWEEN 1 AND 300),
 set_by uuid NOT NULL,
 set_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, patient_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities (tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index (tenant_id, patient_id)
);
CREATE TABLE restricted_record_openings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 opening_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 reason_code text CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 note text CHECK (length(btrim(note)) BETWEEN 1 AND 300),
 opened_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, opening_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities (tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index (tenant_id, patient_id),
 CONSTRAINT restricted_record_openings_note_with_reason CHECK (note IS NULL OR reason_code IS NOT NULL)
);
CREATE INDEX restricted_record_marks_patient_fk ON restricted_record_marks (tenant_id, patient_id);
CREATE INDEX restricted_record_openings_patient_fk ON restricted_record_openings (tenant_id, patient_id);
CREATE INDEX restricted_record_openings_patient ON restricted_record_openings (tenant_id, facility_id, patient_id, opened_at DESC);
CREATE INDEX restricted_record_openings_actor ON restricted_record_openings (tenant_id, facility_id, actor_id, patient_id, opened_at DESC);
CREATE TABLE restricted_record_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version integer NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 ask_reason boolean NOT NULL,
 reason_hours integer NOT NULL CHECK (reason_hours BETWEEN 1 AND 168),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities (tenant_id, facility_id)
);
-- Added to only, versions advance by one, and the time is the database's own.
CREATE FUNCTION restricted_records_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
DECLARE last integer;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'restricted record entries are append-only' USING ERRCODE = '23514'; END IF;
 IF TG_TABLE_NAME = 'restricted_record_openings' THEN
  NEW.opened_at := transaction_timestamp();
  RETURN NEW;
 ELSIF TG_TABLE_NAME = 'restricted_record_marks' THEN
  SELECT max(version) INTO last FROM restricted_record_marks m WHERE m.tenant_id = NEW.tenant_id AND m.facility_id = NEW.facility_id AND m.patient_id = NEW.patient_id;
  NEW.set_at := transaction_timestamp();
 ELSE
  SELECT max(version) INTO last FROM restricted_record_settings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id;
  NEW.changed_at := transaction_timestamp();
 END IF;
 IF NEW.version <> COALESCE(last, 0) + 1 THEN RAISE EXCEPTION 'restricted record versions advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION restricted_records_guard() FROM PUBLIC;
DO $each$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['restricted_record_marks','restricted_record_openings','restricted_record_settings'] LOOP
  EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION restricted_records_guard()', t||'_guard', t);
  EXECUTE format('CREATE TRIGGER %I BEFORE TRUNCATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION restricted_records_guard()', t||'_no_truncate', t);
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
  EXECUTE format('REVOKE ALL ON %I FROM PUBLIC', t);
 END LOOP;
END
$each$;
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
