-- MEDICURIA V016 (M37 only, additive): per-hospital communication settings and authorized dead-letter redrive evidence.
BEGIN;
CREATE TABLE medicuria_operations.notification_settings(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 internal_enabled boolean NOT NULL DEFAULT true,
 email_enabled boolean NOT NULL DEFAULT false,
 sms_enabled boolean NOT NULL DEFAULT false,
 push_enabled boolean NOT NULL DEFAULT false,
 default_locale char(2) NOT NULL DEFAULT 'en' CHECK(default_locale IN('en','fr')),
 ack_window_minutes integer NOT NULL DEFAULT 30 CHECK(ack_window_minutes BETWEEN 1 AND 1440),
 receipt_wait_minutes integer NOT NULL DEFAULT 15 CHECK(receipt_wait_minutes BETWEEN 1 AND 240),
 revision bigint NOT NULL DEFAULT 1 CHECK(revision>=1),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id)
);
CREATE TABLE medicuria_operations.notification_redrives(
 redrive_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 reason varchar(200) NOT NULL CHECK(char_length(reason) BETWEEN 8 AND 200),
 previous_error_code varchar(80),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX notification_redrives_item ON medicuria_operations.notification_redrives(cell_id,facility_id,item_id,created_at DESC);
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['notification_settings','notification_redrives'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY operations_scoped_m37 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime '||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.notification_settings TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.notification_redrives TO medicuria_operations_runtime;
COMMIT;
