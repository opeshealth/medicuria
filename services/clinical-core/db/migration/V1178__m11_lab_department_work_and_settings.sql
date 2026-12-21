-- MEDICURIA V1178 - M11 laboratory department work and hospital choices (drawing 6-laboratory.html). Additive: new columns with the drawn default,
-- three new tables and their guards; no row is changed. R1178 holds the grants and row policies. Ships EMPTY: no task, plan or proposal is seeded.
--
-- 1. More hospital settings on lab_settings_versions, defaults as drawn (registers/facility-settings.d/lab-department.json):
--      result_release_roles      who may validate and release: supervisor and technicians (default), or the supervisor only
--      retire_second_person      a test or limit is retired only through a proposal another person approved (default on)
--      urgent_turnaround_minutes target of an urgent sample, for the late samples (STAT has its own since V512)
--      show_*, settings_visible_to, stock_requests_page, reagent_store_categories: what the laboratory pages show
-- 2. "Supervisor only" is stamped on the row by the service and checked here too, so the setting cannot be bypassed below the service.
--    It never replaces the second person: V092 still refuses whoever entered the result, whatever this setting says.
-- 3. Proposal to retire (drawing: Propose to retire, source, note, Send for approval), approved by a different person.
-- 4. Laboratory task list (drawing: Team and tasks) with its append-only history.
-- 5. Daily control plan per analyzer and level: control name, target, tolerance (SD). Each change is a new version.
BEGIN;
ALTER TABLE lab_settings_versions
 ADD COLUMN result_release_roles text NOT NULL DEFAULT 'SUPERVISOR_AND_TECHNICIANS' CHECK (result_release_roles IN ('SUPERVISOR_AND_TECHNICIANS','SUPERVISOR_ONLY')),
 ADD COLUMN retire_second_person boolean NOT NULL DEFAULT true,
 ADD COLUMN urgent_turnaround_minutes integer NOT NULL DEFAULT 120 CHECK (urgent_turnaround_minutes BETWEEN 1 AND 10080),
 ADD COLUMN show_sample_types_tab boolean NOT NULL DEFAULT false,
 ADD COLUMN show_equipment_administration boolean NOT NULL DEFAULT false,
 ADD COLUMN show_control_run_table boolean NOT NULL DEFAULT false,
 ADD COLUMN settings_visible_to text NOT NULL DEFAULT 'SUPERVISOR_ONLY' CHECK (settings_visible_to IN ('SUPERVISOR_ONLY','ALL_LABORATORY')),
 ADD COLUMN stock_requests_page text NOT NULL DEFAULT 'SHARED' CHECK (stock_requests_page IN ('SHARED','LABORATORY')),
 -- NULL: the registered default list of words applies (LabSettingsService), so the default is written in one place only.
 ADD COLUMN reagent_store_categories text[] CHECK (reagent_store_categories IS NULL OR cardinality(reagent_store_categories) BETWEEN 1 AND 40);

-- ---------------------------------------------------------------- who validated or released, as supervisor or not
ALTER TABLE lab_result_verifications ADD COLUMN as_supervisor boolean NOT NULL DEFAULT false;
ALTER TABLE lab_reports ADD COLUMN as_supervisor boolean NOT NULL DEFAULT false;
ALTER TABLE lab_sendout_events
 ADD COLUMN as_supervisor boolean NOT NULL DEFAULT false,
 -- The scan of the outside report: the id of a document kept in the hospital's document store (operations), never the file itself.
 ADD COLUMN report_document_id uuid CHECK (report_document_id IS NULL OR event_kind = 'RESULT_RECEIVED');
CREATE FUNCTION lab_release_role_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE who text;
BEGIN
 IF NEW.as_supervisor THEN RETURN NEW; END IF;
 SELECT result_release_roles INTO who FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF coalesce(who, 'SUPERVISOR_AND_TECHNICIANS') = 'SUPERVISOR_ONLY' THEN
  RAISE EXCEPTION 'supervisor_required' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_release_role_guard() FROM PUBLIC;
CREATE TRIGGER lab_result_verifications_release_role BEFORE INSERT ON lab_result_verifications FOR EACH ROW WHEN (NEW.decision = 'VERIFIED') EXECUTE FUNCTION lab_release_role_guard();
CREATE TRIGGER lab_reports_release_role BEFORE INSERT ON lab_reports FOR EACH ROW EXECUTE FUNCTION lab_release_role_guard();
CREATE TRIGGER lab_sendout_events_release_role BEFORE INSERT ON lab_sendout_events FOR EACH ROW WHEN (NEW.event_kind = 'REVIEWED') EXECUTE FUNCTION lab_release_role_guard();

-- ---------------------------------------------------------------- proposal to retire
CREATE TABLE lab_config_retirements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 retirement_id uuid NOT NULL,
 command_id uuid NOT NULL,
 config_id uuid NOT NULL,
 source_ref text NOT NULL CHECK (length(btrim(source_ref)) BETWEEN 1 AND 300),
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 status text NOT NULL DEFAULT 'PROPOSED' CHECK (status IN ('PROPOSED','APPROVED','REJECTED')),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_note text CHECK (review_note IS NULL OR length(btrim(review_note)) BETWEEN 1 AND 300),
 PRIMARY KEY (tenant_id, facility_id, retirement_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, config_id) REFERENCES lab_config_versions(tenant_id, facility_id, config_id),
 CHECK ((status = 'PROPOSED') = (reviewed_by IS NULL)),
 CHECK ((reviewed_by IS NULL) = (reviewed_at IS NULL)),
 -- Nobody approves their own proposal; not a setting.
 CONSTRAINT lab_config_retirements_two_people CHECK (reviewed_by IS NULL OR reviewed_by <> proposed_by),
 CHECK (status <> 'REJECTED' OR review_note IS NOT NULL)
);
CREATE UNIQUE INDEX lab_config_retirements_one_open ON lab_config_retirements(tenant_id, facility_id, config_id) WHERE status = 'PROPOSED';
ALTER TABLE lab_config_retirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_config_retirements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_config_retirements FROM PUBLIC;
CREATE FUNCTION lab_config_retirements_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'retirement proposals are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'PROPOSED' THEN RAISE EXCEPTION 'the review of a retirement proposal is final' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.retirement_id,NEW.command_id,NEW.config_id,NEW.source_ref,NEW.note,NEW.proposed_by,NEW.proposed_at)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.retirement_id,OLD.command_id,OLD.config_id,OLD.source_ref,OLD.note,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'a retirement proposal is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_config_retirements_guard() FROM PUBLIC;
CREATE TRIGGER lab_config_retirements_guard BEFORE UPDATE OR DELETE ON lab_config_retirements FOR EACH ROW EXECUTE FUNCTION lab_config_retirements_guard();

-- ACTIVE -> RETIRED happens in two ways: a newer version of the same key is being activated by this reviewer (it is still PROPOSED at that moment, by
-- somebody else), or a proposal to retire was approved by this reviewer. The hospital may switch the proposal off.
CREATE FUNCTION lab_config_retire_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE second_person boolean;
BEGIN
 -- config_key is a generated column: PostgreSQL has not filled it in NEW yet in a BEFORE trigger, so OLD is read below.
 SELECT retire_second_person INTO second_person FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF NOT coalesce(second_person, true) THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM lab_config_versions n WHERE n.tenant_id = NEW.tenant_id AND n.facility_id = NEW.facility_id AND n.config_key = OLD.config_key
     AND n.status = 'PROPOSED' AND n.proposed_by <> NEW.retired_by) THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM lab_config_retirements r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.config_id = NEW.config_id
     AND r.status = 'APPROVED' AND r.reviewed_by = NEW.retired_by) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'retirement_proposal_required' USING ERRCODE = '23514';
END
$guard$;
REVOKE ALL ON FUNCTION lab_config_retire_guard() FROM PUBLIC;
CREATE TRIGGER lab_config_versions_retire_guard BEFORE UPDATE ON lab_config_versions FOR EACH ROW
 WHEN (OLD.status = 'ACTIVE' AND NEW.status = 'RETIRED') EXECUTE FUNCTION lab_config_retire_guard();

-- ---------------------------------------------------------------- laboratory tasks
CREATE TABLE lab_tasks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 task_id uuid NOT NULL,
 command_id uuid NOT NULL,
 what text NOT NULL CHECK (length(btrim(what)) BETWEEN 1 AND 200),
 task_kind text NOT NULL CHECK (task_kind IN ('BENCH','SAMPLES','QUALITY_CONTROL','EQUIPMENT','STOCK','OTHER')),
 priority text NOT NULL CHECK (priority IN ('ROUTINE','URGENT','ASAP','STAT')),
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 due_at timestamptz,
 assigned_to uuid,
 status text NOT NULL CHECK (status IN ('NOT_ASSIGNED','ASSIGNED','IN_PROGRESS','DONE','CANCELLED')),
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 done_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, task_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 CHECK (status <> 'NOT_ASSIGNED' OR assigned_to IS NULL),
 CHECK (status NOT IN ('ASSIGNED','IN_PROGRESS','DONE') OR assigned_to IS NOT NULL),
 CHECK ((status = 'DONE') = (done_at IS NOT NULL))
);
CREATE INDEX lab_tasks_open_idx ON lab_tasks(tenant_id, facility_id, status, due_at);
CREATE INDEX lab_tasks_assignee_idx ON lab_tasks(tenant_id, facility_id, assigned_to, status);
ALTER TABLE lab_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_tasks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_tasks FROM PUBLIC;
CREATE FUNCTION lab_tasks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'laboratory tasks are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status IN ('DONE','CANCELLED') THEN RAISE EXCEPTION 'a closed laboratory task does not change' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.task_id,NEW.command_id,NEW.what,NEW.task_kind,NEW.priority,NEW.note,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.task_id,OLD.command_id,OLD.what,OLD.task_kind,OLD.priority,OLD.note,OLD.created_by,OLD.created_at) THEN
  RAISE EXCEPTION 'what a laboratory task asks is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'task version must advance by one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
REVOKE ALL ON FUNCTION lab_tasks_guard() FROM PUBLIC;
CREATE TRIGGER lab_tasks_guard BEFORE UPDATE OR DELETE ON lab_tasks FOR EACH ROW EXECUTE FUNCTION lab_tasks_guard();

CREATE TABLE lab_task_events (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 event_id uuid NOT NULL,
 command_id uuid NOT NULL,
 task_id uuid NOT NULL,
 task_version integer NOT NULL CHECK (task_version >= 1),
 status text NOT NULL CHECK (status IN ('NOT_ASSIGNED','ASSIGNED','IN_PROGRESS','DONE','CANCELLED')),
 assigned_to uuid,
 due_at timestamptz,
 performed_by uuid NOT NULL,
 performed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, event_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, task_id, task_version),
 FOREIGN KEY (tenant_id, facility_id, task_id) REFERENCES lab_tasks(tenant_id, facility_id, task_id)
);
ALTER TABLE lab_task_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_task_events FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_task_events FROM PUBLIC;
CREATE TRIGGER lab_task_events_append_only BEFORE UPDATE OR DELETE ON lab_task_events FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();

-- ---------------------------------------------------------------- daily control plan
CREATE TABLE lab_qc_plan_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 plan_id uuid NOT NULL,
 command_id uuid NOT NULL,
 analyzer_code text NOT NULL CHECK (analyzer_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 control_level text NOT NULL CHECK (control_level ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 version integer NOT NULL CHECK (version >= 1),
 -- false: this control is no longer run every day (a new version, nothing is deleted)
 daily boolean NOT NULL,
 control_name text CHECK (control_name IS NULL OR length(btrim(control_name)) BETWEEN 1 AND 120),
 target_value numeric,
 tolerance numeric CHECK (tolerance IS NULL OR tolerance >= 0),
 unit text CHECK (unit IS NULL OR unit ~ '^[^\s]{1,64}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, plan_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, analyzer_code, control_level, version),
 FOREIGN KEY (tenant_id, facility_id, analyzer_code) REFERENCES lab_analyzers(tenant_id, facility_id, analyzer_code),
 CHECK (tolerance IS NULL OR target_value IS NOT NULL)
);
ALTER TABLE lab_qc_plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_qc_plan_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_qc_plan_versions FROM PUBLIC;
CREATE TRIGGER lab_qc_plan_versions_append_only BEFORE UPDATE OR DELETE ON lab_qc_plan_versions FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();

-- The new tables take the M39 cell write fence like every other clinical table (same idempotent call as V1155).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
