-- MEDICURIA M33 -- who may ask for emergency access (by job) and by when it is reviewed are set on the settings page (27 December 2026).
-- ADDITIVE; requires break_glass_request_by_job_v1.sql and break_glass_review_delay_v1.sql. Re-appliable. Changes no value by itself.
-- The choice and its second person are in the sign-in database (medicuria_signin.admin_settings, V445). The sign-in service first reads the values in
-- force here, so the page starts with what the hospital already had, and then copies each approved change (set_emergency_access).
-- The review cannot be switched off: the hours stay between 1 and 720 (check of bg_review_delays).
-- Undo: undo/U_emergency_access_settings_v1.sql.
BEGIN;
DO $g$ BEGIN
 IF to_regclass('medicuria_identity.bg_review_delays') IS NULL THEN RAISE EXCEPTION 'apply break_glass_review_delay_v1.sql first'; END IF;
 IF to_regprocedure('medicuria_identity.bg_may_request_by_job(uuid,uuid,uuid)') IS NULL THEN RAISE EXCEPTION 'apply break_glass_request_by_job_v1.sql first'; END IF;
END $g$;

-- The values in force: the hours, a bar, then the jobs joined with commas ("24|JOB_DOCTOR,JOB_NURSE"). The default jobs are those of bg_may_request_by_job.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_access_in_force(p_cell uuid) RETURNS text
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 RETURN COALESCE((SELECT min(review_hours) FROM medicuria_identity.bg_review_delays WHERE cell_id=p_cell),24)::text||'|'||COALESCE((
  SELECT string_agg(DISTINCT j.profile_code,',' ORDER BY j.profile_code) FROM medicuria_identity.job_access j
  WHERE j.cell_id=p_cell AND COALESCE(j.may_ask_emergency_access,j.profile_code IN('JOB_DOCTOR','JOB_SPECIALIST_DOCTOR','JOB_SURGEON','JOB_ANAESTHETIST',
   'JOB_NURSE','JOB_TRIAGE_NURSE','JOB_WARD_MANAGER','JOB_THEATRE_NURSE'))),'');
END $$;
-- Called by the sign-in service with the approved values. Says whether anything changed. A list without one job of this hospital changes nothing:
-- somebody must always be able to ask in an emergency.
CREATE OR REPLACE FUNCTION medicuria_identity.set_emergency_access(p_cell uuid,p_hours integer,p_jobs text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
DECLARE v_jobs text[]:=string_to_array(p_jobs,','); v_rows integer; v_changed boolean:=false;
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 IF p_hours IS NULL OR p_hours NOT BETWEEN 1 AND 720 THEN RAISE EXCEPTION 'REVIEW_HOURS_INVALID' USING ERRCODE='22023'; END IF;
 INSERT INTO medicuria_identity.bg_review_delays AS d(cell_id,facility_id,review_hours)
  SELECT DISTINCT p_cell,j.facility_id,p_hours FROM medicuria_identity.job_access j WHERE j.cell_id=p_cell
  ON CONFLICT(cell_id,facility_id) DO UPDATE SET review_hours=EXCLUDED.review_hours WHERE d.review_hours<>EXCLUDED.review_hours;
 GET DIAGNOSTICS v_rows=ROW_COUNT; v_changed:=v_rows>0;
 IF EXISTS(SELECT 1 FROM medicuria_identity.job_access WHERE cell_id=p_cell AND active AND profile_code=ANY(v_jobs)) THEN
  UPDATE medicuria_identity.job_access SET may_ask_emergency_access=(profile_code=ANY(v_jobs))
   WHERE cell_id=p_cell AND may_ask_emergency_access IS DISTINCT FROM (profile_code=ANY(v_jobs));
  GET DIAGNOSTICS v_rows=ROW_COUNT; v_changed:=v_changed OR v_rows>0;
 END IF;
 RETURN v_changed;
END $$;
-- Would this list open emergency access to a job the person holds, which may not ask today? Nobody opens an access for themselves, so that person can
-- neither propose nor approve it.
CREATE OR REPLACE FUNCTION medicuria_identity.emergency_jobs_open_own(p_cell uuid,p_who uuid,p_jobs text) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,medicuria_identity,pg_temp AS $$
BEGIN
 IF p_cell IS NULL OR p_cell IS DISTINCT FROM NULLIF(current_setting('medicuria.cell',true),'')::uuid THEN RAISE EXCEPTION 'SCOPE_DENIED' USING ERRCODE='42501'; END IF;
 RETURN EXISTS(SELECT 1 FROM medicuria_identity.staff_assignments a WHERE a.cell_id=p_cell AND a.actor_id=p_who AND a.status='ACTIVE' AND a.ends_at>clock_timestamp()
   AND a.profile_code=ANY(string_to_array(regexp_replace(p_jobs,'\s','','g'),','))
   AND NOT a.profile_code=ANY(string_to_array(split_part(medicuria_identity.emergency_access_in_force(p_cell),'|',2),',')));
END $$;
REVOKE ALL ON FUNCTION medicuria_identity.emergency_access_in_force(uuid),medicuria_identity.set_emergency_access(uuid,integer,text),
 medicuria_identity.emergency_jobs_open_own(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_identity.emergency_jobs_open_own(uuid,uuid,text),medicuria_identity.emergency_access_in_force(uuid),medicuria_identity.set_emergency_access(uuid,integer,text) TO medicuria_identity_m33_screens_runtime;
COMMIT;
