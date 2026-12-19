-- MEDICURIA V1068 (M37, additive): staff phone, drawing 20 "Alerts" > "Not my patient: forward".
-- The addressed recipient hands a delivered alert to a named colleague with a reason. The job's recipient changes; every forward is kept
-- here (append-only) with its reason, and audited with an outbox event in the same transaction (NotificationDeliveryService.forward).
-- Nobody forwards to themselves (database check as well as Java). command_id makes a retry after a lost reply return the same forward.
-- (V1000-V1009 would be refused by the migrator as out-of-order: V1067 is already applied, so this is V1068.)
BEGIN;
CREATE TABLE medicuria_operations.notification_forwards(
 id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 command_id uuid NOT NULL,
 from_ref varchar(160) NOT NULL,
 to_ref varchar(160) NOT NULL CHECK(to_ref ~ '^staff:[0-9a-f-]{36}$'),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>=3),
 forwarded_by uuid NOT NULL,
 forwarded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(to_ref<>('staff:'||forwarded_by::text)),
 UNIQUE(cell_id,facility_id,command_id)
);
CREATE INDEX notification_forwards_item ON medicuria_operations.notification_forwards(cell_id,facility_id,item_id);
CREATE FUNCTION medicuria_operations.m37_forward_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'notification_forward_immutable' USING ERRCODE='23000'; END $f$;
CREATE TRIGGER m37_forward_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.notification_forwards
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m37_forward_immutable();
GRANT SELECT,INSERT ON medicuria_operations.notification_forwards TO medicuria_operations_runtime;
ALTER TABLE medicuria_operations.notification_forwards ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.notification_forwards FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.notification_forwards FROM PUBLIC;
CREATE POLICY operations_scoped_m37 ON medicuria_operations.notification_forwards FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
COMMIT;
