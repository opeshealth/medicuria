-- MEDICURIA V015 (M37 only, additive): tamper-evident per-notification audit chain, hard delivery
-- deadline, and permission for the M37 outbox publisher to stamp published_at (column-level UPDATE only).
BEGIN;
ALTER TABLE medicuria_operations.notification_jobs
 ADD COLUMN deliver_by timestamptz DEFAULT (clock_timestamp()+interval '24 hours');
CREATE TABLE medicuria_operations.notification_audit_chain(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 seq integer NOT NULL CHECK(seq>=1),
 event_id uuid NOT NULL,
 prev_hash char(64) NOT NULL CHECK(prev_hash ~ '^[0-9a-f]{64}$'),
 event_hash char(64) NOT NULL CHECK(event_hash ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,item_id,seq),
 UNIQUE(cell_id,facility_id,event_id),
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.audit_events(cell_id,facility_id,event_id)
);
ALTER TABLE medicuria_operations.notification_audit_chain ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_audit_chain FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_audit_chain FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_audit_chain FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.notification_audit_chain TO medicuria_operations_runtime;
GRANT UPDATE(published_at) ON medicuria_operations.outbox TO medicuria_operations_runtime;
COMMIT;
