-- MEDICURIA V1241: drawn steps of drawing 15 registers that no module service records (Start a review, Keep the access, Close an emergency
-- access case after follow-up, Record repair, Run diagnostics, Record qualification, Plan a migration (To), Migration done, Put a message
-- aside, and every other drawn step of a register whose service has no such step). Each step is one append-only row: register code, record reference, step code, the state it moved from and to, the drawn values,
-- the reason, who did it and, for a step that needs a second person or forbids self-review, whose record it was. The record's current
-- drawn state is the state of its latest step. The allowed steps (from, to, reason, second person) are the server's catalogue
-- (services/operations-core/src/main/resources/admin-register-catalogue.json, built from the drawing by
-- tools/build_admin_register_catalogue.py); the database refuses an approval by the record's creator, and refuses an edit or delete, refuses self-review where the row is marked so, and refuses a second-person step
-- by the same person as the step it confirms, unless the facility switched the second person off (stamped on the row).
BEGIN;

CREATE TABLE medicuria_operations.admin_register_steps(
 step_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 register_code varchar(48) NOT NULL CHECK(register_code ~ '^[a-z][a-z0-9-]{1,47}$'),
 record_ref varchar(120) NOT NULL CHECK(record_ref ~ '^[A-Za-z0-9._:|-]{1,120}$'),
 step_code varchar(24) NOT NULL CHECK(step_code ~ '^[a-z][a-z0-9_]{1,23}$'),
 from_state varchar(16) CHECK(from_state IS NULL OR from_state ~ '^[A-Z_]{2,16}$'),
 to_state varchar(16) NOT NULL CHECK(to_state ~ '^[A-Z_]{2,16}$'),
 step_values jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(step_values)='object'),
 reason varchar(500) CHECK(reason IS NULL OR (length(btrim(reason))>=5 AND reason !~ '[[:cntrl:]]')),
 subject_actor_id uuid,
 -- Who created the record (its start step here, or its author in its own module): an approval is never by them, never a setting.
 creator_actor_id uuid,
 approval boolean NOT NULL DEFAULT false,
 confirms_step_id uuid,
 confirms_actor_id uuid,
 second_person_required boolean NOT NULL DEFAULT false,
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash char(64) NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 -- Nobody reviews their own access, never a setting.
 CHECK(subject_actor_id IS NULL OR subject_actor_id<>actor_id),
 CHECK(NOT approval OR creator_actor_id IS NULL OR creator_actor_id<>actor_id),
 CHECK(NOT second_person_required OR (confirms_actor_id IS NOT NULL AND confirms_actor_id<>actor_id)),
 UNIQUE(cell_id,facility_id,step_id),
 UNIQUE(cell_id,facility_id,actor_id,command_id)
);
CREATE INDEX admin_register_steps_record ON medicuria_operations.admin_register_steps(cell_id,facility_id,register_code,record_ref,recorded_at DESC);

CREATE TABLE medicuria_operations.admin_register_step_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 step_id uuid NOT NULL,
 event_type varchar(48) NOT NULL CHECK(event_type='ADMIN_REGISTER_STEP_RECORDED'),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,step_id) REFERENCES medicuria_operations.admin_register_steps(cell_id,facility_id,step_id)
);
CREATE INDEX admin_register_step_outbox_pending ON medicuria_operations.admin_register_step_outbox(created_at,event_id) WHERE published_at IS NULL;

CREATE TRIGGER admin_register_steps_no_change BEFORE UPDATE OR DELETE ON medicuria_operations.admin_register_steps
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.admin_record_append_only();
CREATE TRIGGER admin_register_steps_no_truncate BEFORE TRUNCATE ON medicuria_operations.admin_register_steps
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.admin_record_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['admin_register_steps','admin_register_step_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT ON medicuria_operations.admin_register_steps TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.admin_register_step_outbox TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
