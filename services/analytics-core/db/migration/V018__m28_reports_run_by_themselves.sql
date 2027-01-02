-- MEDICURIA V018 (M28, additive): due report schedules, queued reports and expired exports are handled without a person pressing a button.
--  * m28_report_work: the worker is not bound to one facility. It learns which facilities have work, and of which kind, through this function only (ids and
--    three yes or no, no report and no figure). The work itself runs per facility under FORCE RLS as the restricted runtime role.
--  * The owner policies let that function read the three tables; the runtime role gets nothing from them.
-- No stored row changes. The earlier service keeps working and does not call it. Undo: db/undo/U018.
BEGIN;
CREATE POLICY m28_report_work_owner ON medicuria_analytics.schedules FOR SELECT TO CURRENT_USER USING(true);
CREATE POLICY m28_report_work_owner ON medicuria_analytics.report_runs FOR SELECT TO CURRENT_USER USING(true);
CREATE POLICY m28_report_work_owner ON medicuria_analytics.exports FOR SELECT TO CURRENT_USER USING(true);
CREATE INDEX schedules_due ON medicuria_analytics.schedules(next_run_at) WHERE enabled;
CREATE INDEX runs_queued ON medicuria_analytics.report_runs(cell_id,facility_id) WHERE status='QUEUED';
CREATE INDEX exports_ready ON medicuria_analytics.exports(expires_at) WHERE status='READY';
CREATE FUNCTION medicuria_analytics.m28_report_work(p_now timestamptz,max_rows integer)
RETURNS TABLE(cell_id uuid,facility_id uuid,schedules_due boolean,runs_queued boolean,exports_expired boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
 SELECT w.cell_id,w.facility_id,bool_or(w.kind='SCHEDULE'),bool_or(w.kind='RUN'),bool_or(w.kind='EXPORT') FROM (
  SELECT s.cell_id,s.facility_id,'SCHEDULE' AS kind FROM medicuria_analytics.schedules s WHERE s.enabled AND s.next_run_at<=p_now
  UNION SELECT r.cell_id,r.facility_id,'RUN' FROM medicuria_analytics.report_runs r WHERE r.status='QUEUED'
  UNION SELECT e.cell_id,e.facility_id,'EXPORT' FROM medicuria_analytics.exports e WHERE e.status='READY' AND e.expires_at<=p_now
 ) w GROUP BY w.cell_id,w.facility_id ORDER BY 1,2 LIMIT LEAST(GREATEST(max_rows,1),500)
$f$;
REVOKE ALL ON FUNCTION medicuria_analytics.m28_report_work(timestamptz,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_analytics.m28_report_work(timestamptz,integer) TO medicuria_analytics_runtime;
COMMIT;
