-- MEDICURIA V1221 (operations, additive): reports that leave the hospital (drawing 12-director, Reports > "Reports waiting to leave").
-- A report is recorded as WAITING, then approved or refused by a different person (the database checks it), then marked SENT once it
-- has left. Rows are never deleted; each change is one version up and writes gov_audit_events and gov_outbox (V610) in the same
-- transaction. Its file and any proof go to the V1240 attachment store under register director-reports. FORCE row-level security.
BEGIN;
CREATE TABLE medicuria_operations.gov_reports(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, report_id uuid NOT NULL,
 title varchar(200) NOT NULL CHECK(length(btrim(title))>=3),
 destination varchar(200) NOT NULL CHECK(length(btrim(destination))>=2),
 period_from date NOT NULL, period_to date NOT NULL,
 state varchar(8) NOT NULL DEFAULT 'WAITING' CHECK(state IN('WAITING','APPROVED','REFUSED','SENT')),
 decided_by uuid, decided_at timestamptz, decision_note varchar(500),
 sent_by uuid, sent_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,report_id),
 CONSTRAINT gov_report_period CHECK(period_to>=period_from),
 CONSTRAINT gov_report_decided CHECK(state='WAITING' OR (decided_by IS NOT NULL AND decided_by<>created_by)),
 CONSTRAINT gov_report_sent CHECK(state<>'SENT' OR sent_by IS NOT NULL)
);
CREATE INDEX gov_reports_state ON medicuria_operations.gov_reports(cell_id,facility_id,state,created_at);
CREATE TRIGGER gov_reports_no_delete BEFORE DELETE ON medicuria_operations.gov_reports FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_forbid_mutation();
CREATE FUNCTION medicuria_operations.gov_report_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'gov_stale_version'; END IF;
 IF NOT ((OLD.state='WAITING' AND NEW.state IN('APPROVED','REFUSED')) OR (OLD.state='APPROVED' AND NEW.state='SENT')) THEN RAISE EXCEPTION 'gov_report_invalid_state'; END IF;
 IF (NEW.title,NEW.destination,NEW.period_from,NEW.period_to,NEW.created_by,NEW.created_at) IS DISTINCT FROM (OLD.title,OLD.destination,OLD.period_from,OLD.period_to,OLD.created_by,OLD.created_at) THEN RAISE EXCEPTION 'gov_immutable'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.gov_report_guard() FROM PUBLIC;
CREATE TRIGGER gov_reports_guard BEFORE UPDATE ON medicuria_operations.gov_reports FOR EACH ROW EXECUTE FUNCTION medicuria_operations.gov_report_guard();
ALTER TABLE medicuria_operations.gov_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.gov_reports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.gov_reports FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.gov_reports FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.gov_reports TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
