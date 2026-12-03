-- MEDICURIA R002 (runtime-authority overlay, NOT a schema migration) - M04/M05/M06 longitudinal case store.
-- SHARED by M04 encounters/ADT, M05 documentation and M06 observations: the three modules persist through ONE encrypted case aggregate
-- (V020), so one overlay serves all of them. It lives outside db/migration because tools/audit_postgres_migrations.py forbids GRANT and
-- CREATE POLICY in the authority-free schema migrations (an integration-lead rule). Apply AFTER V001-V022, only where the runtime role is provisioned.
-- Additive only. Scope contract already used by LongitudinalJdbcScope: transaction-local app.tenant_id, app.facility_id, app.patient_id,
-- app.encounter_id, echoed back and verified by the adapter. No hospital role provisioning, key custody, consent policy or deployment is implied.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime (LOGIN NOSUPERUSER NOBYPASSRLS NOINHERIT, non-owner) before applying R002';
 END IF;
 IF (SELECT rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'medicuria_clinical_runtime must not be superuser, BYPASSRLS, CREATEROLE, CREATEDB or REPLICATION';
 END IF;
END $guard$;

-- The case row: read, create (revision 0 only), and advance by compare-and-set (the adapter updates WHERE revision = <loaded>).
CREATE POLICY longitudinal_case_select ON medicuria_longitudinal_cases_quarantine FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);
CREATE POLICY longitudinal_case_insert ON medicuria_longitudinal_cases_quarantine FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid AND revision=0);
CREATE POLICY longitudinal_case_update ON medicuria_longitudinal_cases_quarantine FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND patient_id=NULLIF(current_setting('app.patient_id',true),'')::uuid AND encounter_id=NULLIF(current_setting('app.encounter_id',true),'')::uuid);

-- Hash-chained events, idempotency receipts and the transactional outbox: append-only for the runtime role (events and receipts are also
-- protected by V020 immutability triggers). Marking an outbox row published belongs to a separate reviewed dispatcher role.
DO $append$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['medicuria_longitudinal_events_quarantine','medicuria_longitudinal_receipts_quarantine','medicuria_longitudinal_outbox_quarantine']
 LOOP
  EXECUTE format('CREATE POLICY longitudinal_append_select ON %I FOR SELECT TO medicuria_clinical_runtime USING '||
   '(tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid '||
   'AND patient_id=NULLIF(current_setting(''app.patient_id'',true),'''')::uuid AND encounter_id=NULLIF(current_setting(''app.encounter_id'',true),'''')::uuid)',t);
  EXECUTE format('CREATE POLICY longitudinal_append_insert ON %I FOR INSERT TO medicuria_clinical_runtime WITH CHECK '||
   '(tenant_id=NULLIF(current_setting(''app.tenant_id'',true),'''')::uuid AND facility_id=NULLIF(current_setting(''app.facility_id'',true),'''')::uuid '||
   'AND patient_id=NULLIF(current_setting(''app.patient_id'',true),'''')::uuid AND encounter_id=NULLIF(current_setting(''app.encounter_id'',true),'''')::uuid)',t);
  EXECUTE format('GRANT SELECT,INSERT ON %I TO medicuria_clinical_runtime',t);
 END LOOP;
END $append$;
GRANT SELECT,INSERT,UPDATE ON medicuria_longitudinal_cases_quarantine TO medicuria_clinical_runtime;
-- Deliberately NOT granted: the V021 outbox-delivery and V022 inbox-consumer tables (separate dispatcher / consumer roles), any DELETE.
COMMIT;
