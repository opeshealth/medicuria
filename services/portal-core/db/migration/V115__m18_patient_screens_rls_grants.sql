BEGIN;
DO $policy$ DECLARE name text; BEGIN
 FOREACH name IN ARRAY ARRAY['appointment_requests','message_threads','messages','patient_preferences'] LOOP
  EXECUTE format('ALTER TABLE synqoria_portal.%I ENABLE ROW LEVEL SECURITY',name);
  EXECUTE format('ALTER TABLE synqoria_portal.%I FORCE ROW LEVEL SECURITY',name);
  EXECUTE format('CREATE POLICY cell_facility_boundary ON synqoria_portal.%I USING
   (cell_id::text=current_setting(''synqoria.cell'',true) AND
    facility_id::text=current_setting(''synqoria.facility'',true))
   WITH CHECK (cell_id::text=current_setting(''synqoria.cell'',true) AND
    facility_id::text=current_setting(''synqoria.facility'',true))',name);
 END LOOP;
END $policy$;
GRANT SELECT,INSERT,UPDATE ON synqoria_portal.appointment_requests,synqoria_portal.message_threads,
 synqoria_portal.messages,synqoria_portal.patient_preferences TO synqoria_portal_runtime;
REVOKE ALL ON FUNCTION synqoria_portal.appointment_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.thread_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.message_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION synqoria_portal.preference_guard() FROM PUBLIC;
COMMIT;
