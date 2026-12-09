-- MEDICURIA R482 (runtime-authority overlay, NOT a schema migration) - M04 ward setup (V482): the clinical runtime may write the ward's
-- floor, wing and number, and may set the round frequency only from a confirmed proposal (trigger in V482). Proposals are read and written
-- only in the tenant and facility the transaction is bound to; a proposal is inserted only by its proposer and settled only by the bound
-- actor, and the database refuses a confirmation by the proposer (V482 CHECK). Apply AFTER V482, R004 and R481, as the migration owner.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R482';
 END IF;
END $guard$;
CREATE POLICY m04_round_frequency_select ON public.ward_round_frequency_proposals FOR SELECT TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid);
CREATE POLICY m04_round_frequency_insert ON public.ward_round_frequency_proposals FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND status='PROPOSED' AND proposed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid AND confirmed_at IS NULL AND withdrawn_at IS NULL);
CREATE POLICY m04_round_frequency_settle ON public.ward_round_frequency_proposals FOR UPDATE TO medicuria_clinical_runtime
 USING (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid AND status='PROPOSED')
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND ((status='CONFIRMED' AND confirmed_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)
    OR (status='WITHDRAWN' AND withdrawn_by=NULLIF(current_setting('app.actor_id',true),'')::uuid)));
GRANT SELECT, INSERT ON public.ward_round_frequency_proposals TO medicuria_clinical_runtime;
GRANT UPDATE (status,confirm_command_id,confirmed_by,confirmed_at,withdrawn_by,withdrawn_at) ON public.ward_round_frequency_proposals TO medicuria_clinical_runtime;
-- Ward record: the setup columns join the status and revision columns R004 already lets the runtime update (m04_ward_update scopes the row).
GRANT UPDATE (floor_label,wing_label,ward_number,round_frequency_hours,round_frequency_proposal_id) ON public.ward_units TO medicuria_clinical_runtime;
COMMIT;
