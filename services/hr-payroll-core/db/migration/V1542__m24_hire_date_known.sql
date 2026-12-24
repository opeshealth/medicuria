-- MEDICURIA M24 V1542: a hire date may be "not known yet" (22 December 2026). Files loaded together carry the loading day, and that day was read as
-- the true hire date: length of service, earned leave, certificates. hire_date stays filled (its checks and the order of changes need it);
-- hire_date_known=false says it must not be counted from or printed. Human Resources enter the true date (POST /staff/{id}/hire-date).
-- Additive: one column and one read function, every existing row keeps its meaning (known). deploy/live/mark-loaded-hire-dates.sh marks the loaded files.
BEGIN;
ALTER TABLE medicuria_hr.staff ADD COLUMN hire_date_known boolean NOT NULL DEFAULT true;
-- The person's own profile reads self_staff(); policies depend on that function, so its answer is not changed and this one stands beside it.
CREATE FUNCTION medicuria_hr.self_hire_date_known() RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $self$
  SELECT coalesce(bool_and(s.hire_date_known),true) FROM medicuria_hr.staff s
  WHERE s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND medicuria_hr.session_actor() IS NOT NULL AND s.user_ref=medicuria_hr.session_actor() AND s.status<>'TERMINATED'
 $self$;
REVOKE ALL ON FUNCTION medicuria_hr.self_hire_date_known() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.self_hire_date_known() TO medicuria_hr_runtime;
COMMIT;
