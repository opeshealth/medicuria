-- MEDICURIA V1069 (M14, additive): theatre case times of the drawing 13-theatre.html (Anaesthesia tab, card "Times": Anaesthesia start,
-- Incision, Closure, Anaesthesia end; form "Record times"). Contract: contracts/openapi/medicuria-m14-case-records-v1.json (/cases/{caseId}/times).
-- Append-only: a new recording supersedes the previous one, which stays as evidence. Audit and outbox reuse m14_audit_events / m14_outbox (V080)
-- in the same transaction (M14CaseRecordsService.recordTimes). The database repeats the Java rules: times in order, case operated.
BEGIN;

CREATE TABLE medicuria_operations.m14_case_times(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, times_id uuid NOT NULL, case_id uuid NOT NULL,
 anaesthesia_start timestamptz NOT NULL, incision timestamptz, closure timestamptz, anaesthesia_end timestamptz,
 recorded_by uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,times_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id),
 CONSTRAINT m14_times_in_order CHECK(
  (incision IS NULL OR incision>=anaesthesia_start) AND
  (closure IS NULL OR closure>=COALESCE(incision,anaesthesia_start)) AND
  (anaesthesia_end IS NULL OR anaesthesia_end>=COALESCE(closure,incision,anaesthesia_start)))
);
CREATE INDEX m14_case_times_case ON medicuria_operations.m14_case_times(cell_id,facility_id,case_id,recorded_at);

CREATE FUNCTION medicuria_operations.m14_case_times_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id
   AND c.state IN('IN_PROCEDURE','RECOVERY','COMPLETED')) THEN RAISE EXCEPTION 'm14_times_wrong_case_state'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_times_guard BEFORE INSERT ON medicuria_operations.m14_case_times FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_case_times_guard();
REVOKE ALL ON FUNCTION medicuria_operations.m14_case_times_guard() FROM PUBLIC;

CREATE TRIGGER m14_case_times_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_case_times FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_case_times_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_case_times FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();

ALTER TABLE medicuria_operations.m14_case_times ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m14_case_times FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m14_case_times FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m14_case_times FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m14_case_times TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
