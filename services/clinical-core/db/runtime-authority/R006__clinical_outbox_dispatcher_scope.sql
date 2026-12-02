-- MEDICURIA R006 (runtime-authority overlay) - the outbox DISPATCHER role. Apply AFTER V001-V026 and R001-R005, as the migration owner.
-- The dispatcher is a platform function: it must see pending events of every tenant to publish them, so its policy is not tenant-scoped; instead
-- its privileges are minimal: it can read events and change ONLY the dispatch-state columns (never content, enforced by privileges and by the
-- V026 trigger), it cannot insert, delete or touch any other table. The role must be provisioned externally (LOGIN NOSUPERUSER NOBYPASSRLS
-- NOINHERIT, non-owner) and is distinct from medicuria_clinical_runtime. Source-integration only; no hospital approval implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_outbox_dispatcher') THEN
  RAISE EXCEPTION 'provision medicuria_outbox_dispatcher before applying R006';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname='medicuria_outbox_dispatcher') THEN
  RAISE EXCEPTION 'medicuria_outbox_dispatcher must not be superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
END $guard$;
CREATE POLICY outbox_dispatcher_select ON clinical_outbox FOR SELECT TO medicuria_outbox_dispatcher USING (true);
CREATE POLICY outbox_dispatcher_update ON clinical_outbox FOR UPDATE TO medicuria_outbox_dispatcher USING (true) WITH CHECK (true);
GRANT SELECT ON clinical_outbox TO medicuria_outbox_dispatcher;
GRANT UPDATE (delivered_at, delivery_attempts, lease_owner, lease_until, fence, next_attempt_at, last_error_class, dead_lettered_at) ON clinical_outbox TO medicuria_outbox_dispatcher;
-- Inbox consumers run in the consuming facility's scope (runtime role): exactly-once effect = marker insert + handler effects in one transaction.
CREATE POLICY inbox_scope_select ON clinical_inbox FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY inbox_scope_insert ON clinical_inbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND processed_at IS NULL);
CREATE POLICY inbox_scope_mark ON clinical_inbox FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND processed_at IS NULL)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT, INSERT ON clinical_inbox TO medicuria_clinical_runtime;
GRANT UPDATE (processed_at) ON clinical_inbox TO medicuria_clinical_runtime;
COMMIT;
