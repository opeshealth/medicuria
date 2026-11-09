-- Durable watermark per source and facility for the M28 outbox feed. No event data is stored here.
BEGIN;
DO $guard$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='synqoria_analytics_feed_runtime'
  AND rolcanlogin AND NOT rolsuper AND NOT rolbypassrls AND NOT rolinherit
  AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolreplication)
 THEN RAISE EXCEPTION 'missing_restricted_analytics_feed_runtime_role'; END IF;
END $guard$;
CREATE SCHEMA synqoria_analytics_feed;
REVOKE ALL ON SCHEMA synqoria_analytics_feed FROM PUBLIC;
CREATE TABLE synqoria_analytics_feed.cursors(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,source_key varchar(48) NOT NULL,
 watermark timestamptz,last_success_at timestamptz,last_error varchar(64),
 quarantined_total bigint NOT NULL DEFAULT 0 CHECK(quarantined_total>=0),
 PRIMARY KEY(cell_id,facility_id,source_key)
);
ALTER TABLE synqoria_analytics_feed.cursors ENABLE ROW LEVEL SECURITY;
ALTER TABLE synqoria_analytics_feed.cursors FORCE ROW LEVEL SECURITY;
CREATE POLICY feed_scope ON synqoria_analytics_feed.cursors TO synqoria_analytics_feed_runtime
 USING(cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid)
 WITH CHECK(cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);
GRANT USAGE ON SCHEMA synqoria_analytics_feed TO synqoria_analytics_feed_runtime;
GRANT SELECT,INSERT,UPDATE ON synqoria_analytics_feed.cursors TO synqoria_analytics_feed_runtime;
COMMIT;
