-- MEDICURIA V1996 (M19, additive): the stores journals of a month reach the ledger by themselves.
--  * m19_stores_journal_runs: one row per facility, when the automatic import last ran and what stopped it. Finance reads it on the ledger page. It names
--    no person and holds no amount; what was imported stays in m19_stores_journal_imports (V664) with its audit record.
--  * m19_stores_journal_scopes: the worker is not bound to one facility. It learns which facilities have a journal waiting through this function only (ids, no
--    content), as V194 does for the messages. The import itself runs per facility under FORCE RLS as the restricted runtime role.
--  * The interval is the M19 setting stores_journal_import_minutes (15 minutes as shipped, 0 = off).
-- The earlier service keeps working and does not read any of it. Needs V664. Undo: U1996.
BEGIN;
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_operations.m19_stores_journal_runs(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 last_run_at timestamptz NOT NULL,
 imported integer NOT NULL DEFAULT 0 CHECK(imported>=0),
 waiting integer NOT NULL DEFAULT 0 CHECK(waiting>=0),
 error_code varchar(120) CHECK(error_code ~ '^[A-Za-z0-9_.:,-]{1,120}$'),
 PRIMARY KEY(cell_id,facility_id)
);
ALTER TABLE medicuria_operations.m19_stores_journal_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_stores_journal_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_stores_journal_runs FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_stores_journal_runs FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_stores_journal_runs TO medicuria_operations_runtime;

CREATE INDEX outbox_stores_journals ON medicuria_operations.outbox(cell_id,facility_id,created_at,event_id) WHERE module_id='M22' AND event_type='STORES_JOURNAL_POSTED';
CREATE POLICY m19_stores_journal_outbox_owner ON medicuria_operations.outbox FOR SELECT TO CURRENT_USER USING(module_id='M22' AND event_type='STORES_JOURNAL_POSTED');
CREATE POLICY m19_stores_journal_imports_owner ON medicuria_operations.m19_stores_journal_imports FOR SELECT TO CURRENT_USER USING(true);
CREATE FUNCTION medicuria_operations.m19_stores_journal_scopes(max_rows integer) RETURNS TABLE(cell_id uuid,facility_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $f$
 SELECT DISTINCT o.cell_id,o.facility_id FROM medicuria_operations.outbox o
 WHERE o.module_id='M22' AND o.event_type='STORES_JOURNAL_POSTED'
  AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_stores_journal_imports i WHERE i.cell_id=o.cell_id AND i.facility_id=o.facility_id AND i.outbox_event_id=o.event_id)
 ORDER BY 1,2 LIMIT LEAST(GREATEST(max_rows,1),500)
$f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_stores_journal_scopes(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_operations.m19_stores_journal_scopes(integer) TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
