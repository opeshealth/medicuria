-- M24 V1555 (additive): who reads and treats a blood exposure report is a hospital setting (exposure_report_reader): the medical director (default),
-- Human Resources, or either. Until now no job could treat one. Only the kind 'exposures' changes: occupational health visits and radiation doses keep the rule of V530.
-- The service says for which job the person acts (medicuria.hr_exposure_job); the database opens the rows only when the hospital's setting names that job.
-- Apply before the HR service of the same release; the earlier service keeps working (it never sets the job, so nothing opens).
BEGIN;
CREATE FUNCTION medicuria_hr.exposure_reports_open() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $f$
 SELECT CASE COALESCE((SELECT s.value #>> '{}' FROM medicuria_hr.facility_settings s WHERE s.setting_key='exposure_report_reader'
    AND s.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND s.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid),'MEDICAL_DIRECTOR')
  WHEN 'HR' THEN COALESCE(current_setting('medicuria.hr_exposure_job',true),'') IN('HR','BOTH')
  WHEN 'EITHER' THEN COALESCE(current_setting('medicuria.hr_exposure_job',true),'') IN('MEDICAL_DIRECTOR','HR','BOTH')
  ELSE COALESCE(current_setting('medicuria.hr_exposure_job',true),'') IN('MEDICAL_DIRECTOR','BOTH') END
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.exposure_reports_open() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.exposure_reports_open() TO medicuria_hr_runtime;
ALTER POLICY hr_occupational_health_records ON medicuria_hr.staff_records
 USING (kind NOT IN ('medical','exposures','dosimetry') OR current_setting('medicuria.hr_conf',true)='on'
        OR staff_id IN (SELECT id FROM medicuria_hr.self_staff()) OR (kind='exposures' AND medicuria_hr.exposure_reports_open()))
 WITH CHECK (kind NOT IN ('medical','exposures','dosimetry') OR current_setting('medicuria.hr_conf',true)='on'
        OR (kind='exposures' AND (staff_id IN (SELECT id FROM medicuria_hr.self_staff()) OR medicuria_hr.exposure_reports_open())));
COMMIT;
