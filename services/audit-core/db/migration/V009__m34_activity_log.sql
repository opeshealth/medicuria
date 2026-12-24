-- MEDICURIA M34 V009 - the activity log: one page over every record of the store, for the people who may read all of it and for heads of department.
-- 1. Indexes that keep the newest-first pages quick with a year of records.
-- 2. department_snapshots, staff_departments, department_heads: which department each member of staff belonged to and when, and who heads which
--    department. The relay copies it from Human Resources and the job assignments; it holds references and codes only, never a name. A copy is
--    never changed: a difference is a new snapshot, and the newest one is in force. confirmed_at says when it was last found unchanged.
-- 3. relay_sources: the state of each source for the technical health page: last record, how many wait, last error. No patient data.
-- Nothing here changes or removes a record of the log. Apply AFTER V008, before the audit service of the same release.
BEGIN;
CREATE INDEX m34_events_time ON medicuria_audit.evidence_events(cell_id,facility_id,occurred_at DESC,id DESC);
CREATE INDEX m34_events_actor_time ON medicuria_audit.evidence_events(cell_id,facility_id,source_actor,occurred_at DESC,id DESC);
CREATE INDEX m34_events_action_time ON medicuria_audit.evidence_events(cell_id,facility_id,action,occurred_at DESC,id DESC);
CREATE INDEX m34_events_source_time ON medicuria_audit.evidence_events(cell_id,facility_id,source_id,occurred_at DESC,id DESC);
-- The store's own actions (reading and exporting the log, exports, holds) appear in the log too; the note of each admission does not.
CREATE INDEX m34_actions_time ON medicuria_audit.audit_actions(cell_id,facility_id,created_at DESC,event_id DESC) WHERE action<>'INGEST';
CREATE INDEX m34_actions_actor_time ON medicuria_audit.audit_actions(cell_id,facility_id,actor_id,created_at DESC,event_id DESC) WHERE action<>'INGEST';

CREATE TABLE medicuria_audit.department_snapshots(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 content_sha256 char(64) NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id)
);
CREATE INDEX m34_department_snapshots_newest ON medicuria_audit.department_snapshots(cell_id,facility_id,received_at DESC,id DESC);
CREATE TABLE medicuria_audit.staff_departments(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,snapshot_id uuid NOT NULL,entry integer NOT NULL CHECK(entry>=1),
 staff_ref uuid NOT NULL,department_code varchar(64) NOT NULL CHECK(department_code ~ '^[A-Z0-9][A-Z0-9_-]{0,63}$'),
 valid_from timestamptz,valid_to timestamptz,
 PRIMARY KEY(cell_id,facility_id,snapshot_id,entry),
 FOREIGN KEY(cell_id,facility_id,snapshot_id) REFERENCES medicuria_audit.department_snapshots(cell_id,facility_id,id),
 CHECK(valid_from IS NULL OR valid_to IS NULL OR valid_to>valid_from)
);
CREATE INDEX m34_staff_departments_staff ON medicuria_audit.staff_departments(cell_id,facility_id,snapshot_id,staff_ref);
CREATE INDEX m34_staff_departments_code ON medicuria_audit.staff_departments(cell_id,facility_id,snapshot_id,department_code);
CREATE TABLE medicuria_audit.department_heads(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,snapshot_id uuid NOT NULL,
 staff_ref uuid NOT NULL,department_code varchar(64) NOT NULL CHECK(department_code ~ '^[A-Z0-9][A-Z0-9_-]{0,63}$'),
 PRIMARY KEY(cell_id,facility_id,snapshot_id,staff_ref,department_code),
 FOREIGN KEY(cell_id,facility_id,snapshot_id) REFERENCES medicuria_audit.department_snapshots(cell_id,facility_id,id)
);
CREATE TABLE medicuria_audit.relay_sources(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,source_id uuid NOT NULL,
 source_key varchar(80) NOT NULL CHECK(source_key ~ '^[a-z0-9][a-z0-9.-]{1,79}$'),
 last_event_at timestamptz,waiting bigint NOT NULL CHECK(waiting>=0),blocked boolean NOT NULL,
 last_error varchar(64) CHECK(last_error IS NULL OR last_error ~ '^[A-Za-z0-9_]{1,64}$'),
 last_polled_at timestamptz,reported_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,source_id),UNIQUE(cell_id,facility_id,source_key)
);

-- What a snapshot said never changes; only the time it was last confirmed moves, and only forward.
CREATE FUNCTION medicuria_audit.department_snapshot_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $f$
BEGIN
 IF TG_OP<>'UPDATE' OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.content_sha256,NEW.received_at) IS DISTINCT FROM
    ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.content_sha256,OLD.received_at) OR NEW.confirmed_at<OLD.confirmed_at THEN
  RAISE EXCEPTION 'department_snapshot_is_final' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_audit.department_snapshot_guard() FROM PUBLIC;
CREATE TRIGGER department_snapshots_guard BEFORE UPDATE OR DELETE ON medicuria_audit.department_snapshots
 FOR EACH ROW EXECUTE FUNCTION medicuria_audit.department_snapshot_guard();
DO $t$ DECLARE rel text; BEGIN
 FOREACH rel IN ARRAY ARRAY['staff_departments','department_heads'] LOOP
  EXECUTE format('CREATE TRIGGER %I_immutable BEFORE UPDATE OR DELETE ON medicuria_audit.%I FOR EACH ROW EXECUTE FUNCTION medicuria_audit.append_only()',rel,rel);
 END LOOP;
 FOREACH rel IN ARRAY ARRAY['department_snapshots','staff_departments','department_heads','relay_sources'] LOOP
  EXECUTE format('CREATE TRIGGER %I_no_truncate BEFORE TRUNCATE ON medicuria_audit.%I FOR EACH STATEMENT EXECUTE FUNCTION medicuria_audit.append_only()',rel,rel);
  EXECUTE format('ALTER TABLE medicuria_audit.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_audit.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('CREATE POLICY m34_cell_boundary ON medicuria_audit.%I TO medicuria_audit_runtime '||
   'USING (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true)) '||
   'WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND facility_id::text=current_setting(''medicuria.facility'',true))',rel);
  EXECUTE format('REVOKE ALL ON medicuria_audit.%I FROM PUBLIC',rel);
  EXECUTE format('GRANT SELECT,INSERT ON medicuria_audit.%I TO medicuria_audit_runtime',rel);
 END LOOP;
END $t$;
GRANT UPDATE(confirmed_at) ON medicuria_audit.department_snapshots TO medicuria_audit_runtime;
GRANT UPDATE(source_key,last_event_at,waiting,blocked,last_error,last_polled_at,reported_at) ON medicuria_audit.relay_sources TO medicuria_audit_runtime;

-- Cover the new tables by the cell write fence where the fence is installed (V005).
DO $fence$ BEGIN
 IF to_regprocedure('medicuria_audit_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_audit_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
