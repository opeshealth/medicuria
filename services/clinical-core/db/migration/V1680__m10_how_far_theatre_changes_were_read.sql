-- MEDICURIA V1680 (M10, additive): up to which moment the ward service has read theatre's changes (moved, postponed or cancelled operations).
-- Until now theatre answered the last 24 hours only: after a longer outage a change was never told to the ward. The service now asks from this moment on.
-- One row for each hospital. It is a place in a list, not a record of care: it holds no patient, and it only moves forward.
-- The earlier service keeps working on this schema: it does not know the table. Apply R1680 after this file and before the service. Undo: db/undo/U1680.
BEGIN;
SET LOCAL lock_timeout = '10s';
CREATE TABLE nursing_theatre_change_reads (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 read_through timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id)
);
COMMENT ON TABLE nursing_theatre_change_reads IS 'Up to when the changes of theatre were read and kept for the wards, one row for each hospital (V1680)';
ALTER TABLE nursing_theatre_change_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE nursing_theatre_change_reads FORCE ROW LEVEL SECURITY;
REVOKE ALL ON nursing_theatre_change_reads FROM PUBLIC;
CREATE FUNCTION nursing_theatre_change_reads_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' OR NEW.tenant_id <> OLD.tenant_id OR NEW.facility_id <> OLD.facility_id OR NEW.read_through < OLD.read_through THEN
  RAISE EXCEPTION 'the place in theatre''s changes only moves forward' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION nursing_theatre_change_reads_guard() FROM PUBLIC;
CREATE TRIGGER nursing_theatre_change_reads_guard BEFORE UPDATE OR DELETE ON nursing_theatre_change_reads
 FOR EACH ROW EXECUTE FUNCTION nursing_theatre_change_reads_guard();
COMMIT;
