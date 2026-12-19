-- MEDICURIA R1141 (runtime-authority overlay) - an approved device-reading setting proposal is applied as the proposer's change.
-- R1061 lets the runtime insert a setting version only with changed_by = the session actor. With the second-person mode (V1062/R1062)
-- the approver applies the proposal and the version is recorded as the proposer's change, so that insert was refused (42501).
-- This adds one more INSERT policy, narrowly: the row must match a proposal in the same tenant and facility that the session actor
-- has just APPROVED (decided_by = actor, never the proposer: V1062 CHECK), with the same command, required value and author, and the
-- version must be the proposal's base version + 1. Maker-checker stays enforced by the database.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R1141';
 END IF;
END $guard$;
DROP POLICY IF EXISTS observation_device_verification_settings_insert_approved ON observation_device_verification_settings;
CREATE POLICY observation_device_verification_settings_insert_approved ON observation_device_verification_settings FOR INSERT TO medicuria_clinical_runtime
 WITH CHECK (tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid AND facility_id=NULLIF(current_setting('app.facility_id',true),'')::uuid
  AND EXISTS (SELECT 1 FROM observation_device_verification_proposals p
   WHERE p.tenant_id=observation_device_verification_settings.tenant_id AND p.facility_id=observation_device_verification_settings.facility_id
    AND p.command_id=observation_device_verification_settings.command_id AND p.status='APPROVED'
    AND p.decided_by=NULLIF(current_setting('app.actor_id',true),'')::uuid
    AND p.proposed_by=observation_device_verification_settings.changed_by
    AND p.required=observation_device_verification_settings.required
    AND p.base_version+1=observation_device_verification_settings.version));
COMMIT;
