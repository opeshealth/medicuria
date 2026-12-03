-- V193 - M37 delivery limits that the administrator of each facility sets (M37-S03). Additive, M37-owned. Apply after V192.
-- Append-only: the newest revision applies from the next message, without a restart. Each row is also the record of who changed what and when.
-- No row means the deployment defaults and LOW, MEDIUM, ROUTINE as the routine severities. An unknown severity stays urgent.
BEGIN;
CREATE TABLE medicuria_operations.notification_limit_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 revision bigint NOT NULL CHECK(revision>=1),
 facility_per_minute integer NOT NULL CHECK(facility_per_minute BETWEEN 1 AND 100000),
 recipient_per_minute integer NOT NULL CHECK(recipient_per_minute BETWEEN 1 AND 60),
 reserve_percent integer NOT NULL CHECK(reserve_percent BETWEEN 5 AND 50),
 routine_severities text[] NOT NULL CHECK(cardinality(routine_severities) BETWEEN 0 AND 10
  AND array_position(routine_severities,NULL) IS NULL AND NOT routine_severities && ARRAY['CRITICAL','EMERGENCY']),
 actor_id uuid NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,revision)
);
ALTER TABLE medicuria_operations.notification_limit_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_limit_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_limit_settings FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_limit_settings FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.notification_limit_settings TO medicuria_operations_runtime;
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $fence$;
COMMIT;
