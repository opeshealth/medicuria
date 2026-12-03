-- V151 - M37 delivery limits shared by every dispatcher instance and kept across restarts. Additive, M37-owned. Apply after V014/V015.
-- One row per cell, facility and limit key holds the count for the current one-minute window (database clock). It is a counter, not evidence:
-- each held message keeps its own append-only attempt, audit and outbox rows. Recipient keys are SHA-256 digests.
BEGIN;
CREATE TABLE medicuria_operations.notification_rate_windows(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 limit_key varchar(80) NOT NULL CHECK(limit_key ~ '^(facility|provider:[a-z0-9_-]{1,40}|recipient:[0-9a-f]{64})$'),
 window_start timestamptz NOT NULL,
 used integer NOT NULL CHECK(used>=1),
 PRIMARY KEY(cell_id,facility_id,limit_key)
);
ALTER TABLE medicuria_operations.notification_rate_windows ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_rate_windows FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_rate_windows FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_rate_windows FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);

-- A window may only move forward, and its count may only grow. The runtime role can therefore never hand back used capacity.
CREATE FUNCTION medicuria_operations.notification_rate_window_guard() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
 IF NEW.window_start>OLD.window_start OR (NEW.window_start=OLD.window_start AND NEW.used>OLD.used) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm37_rate_window_regression' USING ERRCODE='23000';
END $fn$;
CREATE TRIGGER notification_rate_window_guard BEFORE UPDATE ON medicuria_operations.notification_rate_windows
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.notification_rate_window_guard();
GRANT SELECT,INSERT,UPDATE(window_start,used) ON medicuria_operations.notification_rate_windows TO medicuria_operations_runtime;
COMMIT;
