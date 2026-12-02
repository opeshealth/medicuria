-- MEDICURIA R063 (runtime-authority overlay) - M08 release tickets, decisions, handovers, stops. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Apply AFTER V063. Tickets, decisions and handovers are INSERT-only. A stop is resolved once, as the acting service identity.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R063';
 END IF;
END $guard$;

CREATE POLICY m08_tkt_select ON medication_release_tickets FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_tkt_insert ON medication_release_tickets FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND issued_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_release_tickets TO medicuria_clinical_runtime;

CREATE POLICY m08_dec_select ON medication_release_decisions FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_dec_insert ON medication_release_decisions FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_release_decisions TO medicuria_clinical_runtime;

CREATE POLICY m08_hnd_select ON medication_release_handovers FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_hnd_insert ON medication_release_handovers FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_release_handovers TO medicuria_clinical_runtime;

CREATE POLICY m08_stp_select ON medication_release_stops FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m08_stp_insert ON medication_release_stops FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND requested_by=NULLIF(current_setting('app.actor_id',true),'')::uuid);
CREATE POLICY m08_stp_update ON medication_release_stops FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid)
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
GRANT SELECT,INSERT ON medication_release_stops TO medicuria_clinical_runtime;
GRANT UPDATE (resolution,resolved_by,resolved_at,resolution_command_id) ON medication_release_stops TO medicuria_clinical_runtime;

CREATE POLICY m08_release_outbox_insert ON clinical_outbox FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND aggregate_type='medication_release' AND event_type IN ('medication.release.ticket_issued','medication.release.decision_recorded','medication.release.handover_confirmed','medication.release.stop_requested') AND aggregate_revision>=1
  AND delivered_at IS NULL AND delivery_attempts=0);
COMMIT;
