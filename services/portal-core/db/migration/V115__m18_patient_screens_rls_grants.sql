BEGIN;
DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['appointment_requests','message_threads','messages','patient_preferences'] LOOP
  EXECUTE format('ALTER TABLE medicuria_portal.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE medicuria_portal.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON medicuria_portal.%I USING
   (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''medicuria.cell'',true) AND
    facility_id::text=current_setting(''medicuria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON medicuria_portal.appointment_requests,medicuria_portal.message_threads,
 medicuria_portal.messages,medicuria_portal.patient_preferences TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.appointment_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.thread_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.message_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_portal.preference_guard() FROM PUBLIC;
COMMIT;
