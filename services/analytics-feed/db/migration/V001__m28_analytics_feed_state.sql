-- Durable watermark per source and facility for the M28 outbox feed. No event data is stored here.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_analytics_feed_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'missing_restricted_analytics_feed_runtime_role'; END IF;
END $guard$;
CREATE SCHEMA medicuria_analytics_feed;
REVOKE ALL ON SCHEMA medicuria_analytics_feed FROM PUBLIC;
CREATE TABLE medicuria_analytics_feed.cursors(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,source_key varchar(48) NOT NULL,
 watermark timestamptz,last_success_at timestamptz,last_error varchar(64),
 quarantined_total bigint NOT NULL DEFAULT 0 CHECK(quarantined_total>=0),
 PRIMARY KEY(cell_id,facility_id,source_key)
);
ALTER TABLE medicuria_analytics_feed.cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics_feed.cursors FORCE ROW LEVEL SECURITY;
CREATE POLICY feed_scope ON medicuria_analytics_feed.cursors TO medicuria_analytics_feed_runtime
 USING(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT USAGE ON SCHEMA medicuria_analytics_feed TO medicuria_analytics_feed_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_analytics_feed.cursors TO medicuria_analytics_feed_runtime;
COMMIT;
