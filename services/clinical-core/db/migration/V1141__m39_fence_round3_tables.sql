-- M39 cell write fence on the clinical tables created after V1090: V1120 incident_follow_up_events, V1140
-- portal_care_team_choices and chart_openings_against_portal_choice. Same idempotent attach call as V1090.
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
