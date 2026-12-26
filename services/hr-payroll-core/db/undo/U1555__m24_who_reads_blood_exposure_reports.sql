-- Undo of V1555, by a person, after the earlier HR service runs again. The reports stay; a choice the hospital saved stays in facility_settings and is not read any more.
BEGIN;
ALTER POLICY hr_occupational_health_records ON medicuria_hr.staff_records
 USING (kind NOT IN ('medical','exposures','dosimetry') OR current_setting('medicuria.hr_conf',true)='on'
        OR staff_id IN (SELECT id FROM medicuria_hr.self_staff()))
 WITH CHECK (kind NOT IN ('medical','exposures','dosimetry') OR current_setting('medicuria.hr_conf',true)='on'
        OR (kind='exposures' AND staff_id IN (SELECT id FROM medicuria_hr.self_staff())));
DROP FUNCTION medicuria_hr.exposure_reports_open();
COMMIT;
