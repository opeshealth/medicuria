-- MEDICURIA M24 V1547: the person who asked for something is told when it is decided (leave, posts, vacancies, plan, offers, payroll runs, heads).
-- The notice is written in the transaction of the decision, so none is lost and none is sent for a decision that was not saved. A background
-- step (DecisionNoticeWorker) hands it to the notification service; the id is the command id there, so a repeat makes no second message.
-- The words name the matter and the answer only: no amount, no reason and no name of a third person.
-- Additive: one table and one function. FORCE row-level security by cell and facility. The runtime role may change only the delivery columns.
BEGIN;
CREATE TABLE medicuria_hr.decision_notices(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 recipient uuid NOT NULL,                                        -- sign-in account of the person who asked
 decided_by uuid NOT NULL,
 title varchar(200) NOT NULL CHECK(length(btrim(title))>0),
 body varchar(2000) NOT NULL CHECK(length(btrim(body))>0),
 link varchar(300) NOT NULL CHECK(link ~ '^/workforce/[A-Za-z0-9/_-]+$'),
 state varchar(8) NOT NULL DEFAULT 'WAITING' CHECK(state IN ('WAITING','SENT','REFUSED')),
 attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0),
 next_attempt_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 last_error varchar(60), closed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 CHECK((state='WAITING')=(closed_at IS NULL)),
 CHECK(recipient<>decided_by));
CREATE INDEX decision_notices_due ON medicuria_hr.decision_notices(next_attempt_at) WHERE state='WAITING';

ALTER TABLE medicuria_hr.decision_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.decision_notices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.decision_notices FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.decision_notices FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.decision_notices TO medicuria_hr_runtime;
GRANT UPDATE(state,attempts,next_attempt_at,last_error,closed_at) ON medicuria_hr.decision_notices TO medicuria_hr_runtime;

-- What is due over all facilities: identifiers only, never the words. A notice older than a week is old news and stays unsent.
CREATE FUNCTION medicuria_hr.decision_notices_due(p_limit int) RETURNS TABLE(cell_id uuid,facility_id uuid,id uuid,decided_by uuid)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
 SELECT n.cell_id,n.facility_id,n.id,n.decided_by FROM medicuria_hr.decision_notices n
  WHERE n.state='WAITING' AND n.next_attempt_at<=clock_timestamp() AND n.created_at>clock_timestamp()-interval '7 days' ORDER BY n.next_attempt_at,n.id LIMIT p_limit
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.decision_notices_due(int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.decision_notices_due(int) TO medicuria_hr_runtime;

DO $fence$
BEGIN
 IF to_regprocedure('medicuria_hr_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_hr_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
