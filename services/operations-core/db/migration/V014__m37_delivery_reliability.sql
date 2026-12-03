-- MEDICURIA V014 (M37 only, additive): durable dispatch attempts, signed provider receipts,
-- recipient preferences/consent and versioned EN/FR templates. Apply with the migration role
-- AFTER V001-V013; the runtime role never owns objects and never bypasses RLS.
-- No provider credential is stored here. Keys live in the deployment secret store.
BEGIN;
ALTER TABLE medicuria_operations.notification_jobs
 DROP CONSTRAINT IF EXISTS notification_jobs_state_check;
ALTER TABLE medicuria_operations.notification_jobs
 ADD CONSTRAINT notification_jobs_state_check CHECK(state IN
  ('QUEUED','SENT','DELIVERED','ACKNOWLEDGED','FAILED','RETRYING','ESCALATED','DEAD_LETTERED')),
 ADD COLUMN max_attempts integer NOT NULL DEFAULT 6 CHECK(max_attempts BETWEEN 1 AND 20),
 ADD COLUMN sensitivity varchar(16) NOT NULL DEFAULT 'GENERAL' CHECK(sensitivity IN('GENERAL','RESTRICTED')),
 ADD COLUMN locale char(2) NOT NULL DEFAULT 'en' CHECK(locale IN('en','fr')),
 ADD COLUMN sent_at timestamptz,
 ADD COLUMN delivered_at timestamptz,
 ADD COLUMN ack_deadline_at timestamptz,
 ADD COLUMN escalated_at timestamptz,
 ADD COLUMN dead_lettered_at timestamptz,
 ADD COLUMN last_error_class varchar(16) CHECK(last_error_class IN('TRANSIENT','PERMANENT','POLICY','CONFIG')),
 ADD CONSTRAINT notification_dead_letter_time CHECK(state<>'DEAD_LETTERED' OR dead_lettered_at IS NOT NULL),
 ADD CONSTRAINT notification_attempt_cap CHECK(delivery_attempts<=max_attempts+1);

CREATE TABLE medicuria_operations.notification_attempts(
 attempt_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 lease_id uuid NOT NULL,
 attempt_no integer NOT NULL CHECK(attempt_no>=1),
 provider varchar(40) NOT NULL CHECK(provider ~ '^[a-z0-9_-]{1,40}$'),
 outcome varchar(16) NOT NULL CHECK(outcome IN('ACCEPTED','TRANSIENT','PERMANENT','POLICY','CONFIG')),
 error_code varchar(80),
 provider_ref_hash char(64) CHECK(provider_ref_hash ~ '^[0-9a-f]{64}$'),
 trace_id varchar(64) NOT NULL,
 actor_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id,lease_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX notification_attempts_item ON medicuria_operations.notification_attempts
 (cell_id,facility_id,item_id,created_at DESC,attempt_id);

CREATE TABLE medicuria_operations.notification_receipts(
 receipt_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 provider varchar(40) NOT NULL CHECK(provider ~ '^[a-z0-9_-]{1,40}$'),
 provider_event_id varchar(120) NOT NULL,
 key_id varchar(40) NOT NULL,
 event_type varchar(16) NOT NULL CHECK(event_type IN('DELIVERED','FAILED','BOUNCED')),
 occurred_at timestamptz NOT NULL,
 body_digest char(64) NOT NULL CHECK(body_digest ~ '^[0-9a-f]{64}$'),
 applied boolean NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,provider,provider_event_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.items(cell_id,facility_id,id)
);
CREATE INDEX notification_receipts_item ON medicuria_operations.notification_receipts
 (cell_id,facility_id,item_id,received_at DESC,receipt_id);

CREATE TABLE medicuria_operations.notification_preferences(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 recipient_ref varchar(160) NOT NULL,
 channel varchar(32) NOT NULL CHECK(channel IN('internal','email','sms','push')),
 opted_in boolean NOT NULL,
 allow_restricted boolean NOT NULL DEFAULT false,
 consent_scope varchar(80) NOT NULL,
 locale char(2) NOT NULL DEFAULT 'en' CHECK(locale IN('en','fr')),
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,recipient_ref,channel)
);

CREATE TABLE medicuria_operations.notification_templates(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 template_ref varchar(160) NOT NULL,
 version integer NOT NULL CHECK(version>=1),
 locale char(2) NOT NULL CHECK(locale IN('en','fr')),
 body varchar(480) NOT NULL,
 active boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,template_ref,locale,version)
);
CREATE UNIQUE INDEX notification_template_one_active ON medicuria_operations.notification_templates
 (cell_id,facility_id,template_ref,locale) WHERE active;

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['notification_attempts','notification_receipts',
  'notification_preferences','notification_templates']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_m37 ON medicuria_operations.%I FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND ' ||
   'facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id=NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND ' ||
   'facility_id=NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
-- Attempts and receipts are append-only evidence; preferences/templates are maintained by Java guards.
GRANT SELECT,INSERT ON medicuria_operations.notification_attempts TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.notification_receipts TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.notification_preferences TO medicuria_operations_runtime;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.notification_templates TO medicuria_operations_runtime;
COMMIT;
