-- Staff sign-in (docs/specs/SPEC-staff-id-and-pin.md, slice 6): the person's own profile shows the staff ID they sign in with.
-- self_staff() gains staff_id; the return type changes, so the function is dropped and created again with the same grants.
BEGIN;
DROP FUNCTION medicuria_hr.self_staff();
CREATE FUNCTION medicuria_hr.self_staff()
 RETURNS TABLE(id uuid,staff_id varchar,staff_number varchar,given_name varchar,family_name varchar,status varchar,department_id uuid,position_id uuid,hire_date date,termination_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $self$
  SELECT s.id,s.staff_id,s.staff_number,s.given_name,s.family_name,s.status,s.department_id,s.position_id,s.hire_date,s.termination_date
  FROM medicuria_hr.staff s
  WHERE s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND medicuria_hr.session_actor() IS NOT NULL AND s.user_ref=medicuria_hr.session_actor() AND s.status<>'TERMINATED'
  LIMIT 2
 $self$;
REVOKE ALL ON FUNCTION medicuria_hr.self_staff() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.self_staff() TO medicuria_hr_runtime;
COMMIT;
