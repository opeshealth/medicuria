-- MEDICURIA V1691 (M11, additive): an analyser stopped by a failed control returns to use only when the latest control of EVERY level passes.
-- Until now (V512) a control that passed on one level put the machine back in use while another level had failed, and patient results went out on it.
--  1. lab_qc_failed_levels: the levels of an analyser whose latest control failed. A warning neither fails nor repairs a level. A new lot of the same level
--     takes the place of the old one: what counts is the latest run of the level, whatever its lot.
--  2. lab_qc_level_retirements: a level the laboratory does not use any more would hold the machine for ever. A supervisor says so once, with the reason;
--     the runs of that level up to then no longer count. A later run of the level counts again. Nothing is deleted, and this alone never returns a machine:
--     a control must pass afterwards.
--  3. lab_analyzers_qc_release: the database allows no other way out of a failed control: while a level fails the machine stays stopped.
-- A patient-safety rule, not a setting (lab.qcStopOnFail stays the hospital's choice of what a failed control stops). No stored row changes: a machine in
-- use today stays in use. Apply R1691 straight after this file. Undo: db/undo/U1691.
BEGIN;
CREATE TABLE lab_qc_level_retirements (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 retirement_id uuid NOT NULL,
 command_id uuid NOT NULL,
 analyzer_code text NOT NULL,
 control_level text NOT NULL CHECK (control_level ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 300),
 retired_by uuid NOT NULL,
 retired_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, retirement_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, analyzer_code) REFERENCES lab_analyzers(tenant_id, facility_id, analyzer_code)
);
CREATE INDEX lab_qc_level_retirements_level_idx ON lab_qc_level_retirements(tenant_id, facility_id, analyzer_code, control_level, retired_at DESC);
ALTER TABLE lab_qc_level_retirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_qc_level_retirements FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_qc_level_retirements FROM PUBLIC;
CREATE TRIGGER lab_qc_level_retirements_append_only BEFORE UPDATE OR DELETE ON lab_qc_level_retirements FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();
COMMENT ON TABLE lab_qc_level_retirements IS 'A control level of an analyser that is not used any more, with the reason of the supervisor: runs of the level up to retired_at no longer hold the analyser';

-- The levels with commas between them, or null when none fails.
CREATE FUNCTION lab_qc_failed_levels(t uuid, f uuid, analyzer text) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT string_agg(l.control_level, ',' ORDER BY l.control_level) FROM (
  SELECT DISTINCT ON (q.control_level) q.control_level, q.outcome FROM lab_qc_runs q
  WHERE q.tenant_id = t AND q.facility_id = f AND q.analyzer_code = analyzer AND q.outcome <> 'WARNING'
   AND NOT EXISTS (SELECT 1 FROM lab_qc_level_retirements r WHERE r.tenant_id = q.tenant_id AND r.facility_id = q.facility_id
    AND r.analyzer_code = q.analyzer_code AND r.control_level = q.control_level AND r.retired_at >= q.recorded_at)
  ORDER BY q.control_level, q.recorded_at DESC, q.qc_run_id DESC) l
 WHERE l.outcome = 'FAILED'
$$;
REVOKE ALL ON FUNCTION lab_qc_failed_levels(uuid,uuid,text) FROM PUBLIC;

CREATE FUNCTION lab_analyzers_qc_release() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
DECLARE failing text;
BEGIN
 failing := lab_qc_failed_levels(NEW.tenant_id, NEW.facility_id, NEW.analyzer_code);
 -- The machine stays stopped. It is not an error: the control that passed is recorded, also by a service of before this file, which asked for the release.
 IF failing IS NOT NULL THEN NEW.qc_failed := OLD.qc_failed; NEW.status := OLD.status; RETURN NEW; END IF;
 IF NOT EXISTS (SELECT 1 FROM lab_qc_runs p WHERE p.tenant_id = NEW.tenant_id AND p.facility_id = NEW.facility_id AND p.analyzer_code = NEW.analyzer_code
   AND p.outcome = 'PASSED' AND p.recorded_at >= (SELECT coalesce(max(x.recorded_at), '-infinity') FROM lab_qc_runs x
    WHERE x.tenant_id = NEW.tenant_id AND x.facility_id = NEW.facility_id AND x.analyzer_code = NEW.analyzer_code AND x.outcome = 'FAILED')) THEN
  RAISE EXCEPTION 'no control of this analyser passed after the failed one' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION lab_analyzers_qc_release() FROM PUBLIC;
CREATE TRIGGER lab_analyzers_qc_release BEFORE UPDATE ON lab_analyzers FOR EACH ROW
 WHEN (OLD.qc_failed AND NOT NEW.qc_failed) EXECUTE FUNCTION lab_analyzers_qc_release();

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
