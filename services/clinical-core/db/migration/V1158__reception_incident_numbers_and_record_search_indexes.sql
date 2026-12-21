-- V1158: what the drawn Reception pages (docs/drawings/4-reception.html) need from patient records and nursing.
--  (1) Incident reports get a short number per hospital: 1, 2, 3 ... shown as IN-1, IN-2 ... The DATABASE assigns it when a report is
--      written, so the previous version of the service keeps working and nobody can choose or repeat a number. Reports already written are
--      numbered once here, oldest first in each hospital; nothing else on them changes and they stay append-only.
--  (2) Indexes for the search by date of birth alone and for the tasks a person created.
-- Additive. No new table, so the M39 write fence and the row-level security catalogue are unchanged. No grant: R514 already lets the runtime
-- role SELECT and INSERT incident_reports, and its policies keep the numbering inside the caller's own tenant and facility.
-- Rollback: drop the trigger, the function, the column and the two indexes; no other data depends on them.
BEGIN;

ALTER TABLE incident_reports ADD COLUMN report_number bigint;

-- Number the reports already written. The append-only guard and FORCE row-level security are lifted for the owner only, inside this
-- transaction (the ALTER TABLE lock keeps every other session out), and restored before COMMIT, as V505 did.
ALTER TABLE incident_reports NO FORCE ROW LEVEL SECURITY;
ALTER TABLE incident_reports DISABLE TRIGGER incident_reports_guard;
UPDATE incident_reports r SET report_number = q.n
  FROM (SELECT tenant_id, facility_id, incident_id,
               row_number() OVER (PARTITION BY tenant_id, facility_id ORDER BY reported_at, incident_id) AS n
          FROM incident_reports) q
 WHERE r.tenant_id = q.tenant_id AND r.facility_id = q.facility_id AND r.incident_id = q.incident_id;
ALTER TABLE incident_reports ENABLE TRIGGER incident_reports_guard;
ALTER TABLE incident_reports FORCE ROW LEVEL SECURITY;

ALTER TABLE incident_reports ADD CONSTRAINT incident_reports_number_check CHECK (report_number >= 1);
CREATE UNIQUE INDEX incident_reports_number_uq ON incident_reports(tenant_id, facility_id, report_number);

-- The next number of the hospital. A value sent by the caller is ignored. One report at a time per hospital takes a number (the lock is
-- released when its transaction ends), so there is no gap after a rollback and no duplicate between two reports sent together.
CREATE FUNCTION incident_reports_number() RETURNS trigger LANGUAGE plpgsql AS $number$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('incident_reports_number:' || NEW.tenant_id::text || ':' || NEW.facility_id::text, 0));
 SELECT COALESCE(max(i.report_number), 0) + 1 INTO NEW.report_number
   FROM incident_reports i WHERE i.tenant_id = NEW.tenant_id AND i.facility_id = NEW.facility_id;
 RETURN NEW;
END $number$;
REVOKE ALL ON FUNCTION incident_reports_number() FROM PUBLIC;
CREATE TRIGGER incident_reports_number BEFORE INSERT ON incident_reports FOR EACH ROW EXECUTE FUNCTION incident_reports_number();

-- Search by date of birth alone (POST /api/v1/clinical/patients/search) and possible duplicates born on the same day.
CREATE INDEX patient_registration_demographics_born_idx ON patient_registration_demographics(tenant_id, facility_id, date_of_birth)
 WHERE date_of_birth IS NOT NULL;

-- Tasks the caller created (GET /api/v1/clinical/nursing/tasks-created-by-me), most recent due first.
CREATE INDEX nursing_tasks_creator_idx ON nursing_tasks(tenant_id, facility_id, created_by, due_at DESC, task_id DESC);

COMMIT;
