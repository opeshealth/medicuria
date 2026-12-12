-- MEDICURIA R500 (runtime-authority overlay, NOT a schema migration) - bedside clinical charts (V500). The clinical runtime reads and
-- appends rows only in the tenant and facility its transaction is bound to, always as the bound actor (recorded_by). The only UPDATE it
-- holds is the four void columns, and only as the bound actor (voided_by); the guard trigger in V500 refuses every other change, a second
-- void, a delete and a truncate. Outbox events are limited to the chart aggregates and their recorded/voided event types.
-- Who may record, void, read or set the immunisation schedule is checked by the service on the verified capabilities. Apply AFTER V500.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R500';
 END IF;
END $guard$;
DO $policies$
DECLARE t text;
 scope text := 'tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid';
BEGIN
 FOREACH t IN ARRAY ARRAY['chart_fluid_entries','chart_wounds','chart_wound_assessments','chart_growth_measurements','immunisation_schedule_items',
                          'chart_immunisations','chart_labour_episodes','chart_partograph_observations','chart_deliveries'] LOOP
  EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO medicuria_clinical_runtime USING (%s)', t||'_select', t, scope);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR INSERT TO medicuria_clinical_runtime WITH CHECK (%s AND recorded_by=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid AND voided_at IS NULL)', t||'_insert', t, scope);
  EXECUTE format('CREATE POLICY %I ON public.%I FOR UPDATE TO medicuria_clinical_runtime USING (%s AND voided_at IS NULL) WITH CHECK (%s AND voided_by=NULLIF(current_setting(''app.actor_id'',true),'''')::uuid)', t||'_void', t, scope, scope);
  EXECUTE format('GRANT SELECT, INSERT ON public.%I TO medicuria_clinical_runtime', t);
  EXECUTE format('GRANT UPDATE (voided_at, voided_by, void_reason, void_command_id) ON public.%I TO medicuria_clinical_runtime', t);
 END LOOP;
END
$policies$;
CREATE POLICY clinical_chart_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type IN ('chart_fluid_entry','chart_wound','chart_wound_assessment','chart_growth_measurement','immunisation_schedule_item',
                         'chart_immunisation','chart_labour_episode','chart_partograph_observation','chart_delivery')
  AND event_type IN ('chart.recorded','chart.voided')
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
