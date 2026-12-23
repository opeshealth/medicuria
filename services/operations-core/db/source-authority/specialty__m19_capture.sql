-- Run once by the specialty database owner, after creating the login medicuria_m19_capture_reader (NOSUPERUSER NOBYPASSRLS). Read-only.
-- References, the specialty and times only: never the content of an assessment. Running this file again is safe.
BEGIN;
GRANT USAGE ON SCHEMA medicuria_specialty TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,id,patient_ref,package_code) ON medicuria_specialty.episodes TO medicuria_m19_capture_reader;
GRANT SELECT (cell_id,facility_id,id,episode_id,supersedes_id,recorded_at) ON medicuria_specialty.assessments TO medicuria_m19_capture_reader;
DO $p$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['episodes','assessments'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m19_capture_read ON medicuria_specialty.%I',t);
  EXECUTE format($q$CREATE POLICY m19_capture_read ON medicuria_specialty.%I FOR SELECT TO medicuria_m19_capture_reader
   USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)$q$,t);
 END LOOP;
END $p$;
COMMIT;
