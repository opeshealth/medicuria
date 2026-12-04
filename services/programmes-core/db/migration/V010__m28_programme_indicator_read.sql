-- MEDICURIA integrated health programmes: what the M28 programme indicator projection (analytics-core, V010) may read, granted by this schema's owner.
-- Read only, column by column: no patient reference, episode, area, payload, reason or name of a person leaves through these grants. Each table keeps
-- FORCE ROW LEVEL SECURITY and the M28 runtime sees only the cell and facility that its own transaction sets, like the M28 feed (analytics-feed).
-- Applied only where the restricted M28 runtime exists; without it M28 cannot read and every indicator stays unavailable (fail closed).
BEGIN;
DO $grant$
DECLARE rel text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_analytics_runtime' AND NOT rolsuper AND NOT rolbypassrls) THEN
  RAISE NOTICE 'medicuria_analytics_runtime is missing: M28 cannot read programme indicators';
  RETURN;
 END IF;
 GRANT USAGE ON SCHEMA medicuria_programmes TO medicuria_analytics_runtime;
 GRANT SELECT(id,cell_id,facility_id,page_id,indicator_key,revision,name_en,name_fr,unit,numerator_basis,numerator_filter,denominator_basis,denominator_filter,
  min_cell,definition_hash,approval_ref,status,approved_by,decided_at,version) ON medicuria_programmes.indicator_definitions TO medicuria_analytics_runtime;
 GRANT SELECT(cell_id,facility_id,code,status,programmes) ON medicuria_programmes.sur_conditions TO medicuria_analytics_runtime;
 GRANT SELECT(cell_id,facility_id,condition_code,state,first_observed_at,notified_revision) ON medicuria_programmes.sur_cases TO medicuria_analytics_runtime;
 GRANT SELECT(id,cell_id,facility_id,period_start,period_end,conditions) ON medicuria_programmes.sur_report_roster TO medicuria_analytics_runtime;
 GRANT SELECT(cell_id,facility_id,roster_id,status,completeness) ON medicuria_programmes.sur_report_revisions TO medicuria_analytics_runtime;
 GRANT SELECT(cell_id,facility_id,kind,status,created_at,decided_at) ON medicuria_programmes.applications TO medicuria_analytics_runtime;
 GRANT SELECT(id,cell_id,facility_id,value_date,currency) ON medicuria_programmes.remittances TO medicuria_analytics_runtime;
 GRANT SELECT(cell_id,facility_id,remittance_id,status,claimed_minor,paid_minor) ON medicuria_programmes.remittance_lines TO medicuria_analytics_runtime;
 GRANT SELECT(id,cell_id,facility_id,as_of,currency,unmapped_minor,unmapped_accounts) ON medicuria_programmes.expenditure_feeds TO medicuria_analytics_runtime;
 GRANT SELECT(cell_id,facility_id,feed_id,sha_function,net_minor) ON medicuria_programmes.expenditure_lines TO medicuria_analytics_runtime;
 FOREACH rel IN ARRAY ARRAY['indicator_definitions','sur_conditions','sur_cases','sur_report_roster','sur_report_revisions','applications','remittances','remittance_lines',
  'expenditure_feeds','expenditure_lines'] LOOP
  EXECUTE format('DROP POLICY IF EXISTS m28_indicator_read ON medicuria_programmes.%I',rel);
  EXECUTE format('CREATE POLICY m28_indicator_read ON medicuria_programmes.%I FOR SELECT TO medicuria_analytics_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $grant$;
COMMIT;
