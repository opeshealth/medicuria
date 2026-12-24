-- MEDICURIA V1280 - every change of a clinical record or a clinical setting has its record in the command audit (23 December 2026).
-- 1. Tables whose rows already name the person (ward work, stay details, shift assignments, settings, identity proofs, attachments, un-merge) write one row
--    of safety_command_audit (V051: append-only, hash-chained, forwarded to the central log) in the same statement as the change. The database writes it, so
--    no path can save the change without it. Identifiers and a fixed operation name only: no reason text, no value, no name.
-- 2. triage_command_audit: who did each step of a triage case. The triage event (V017) keeps only a digest of the person, so the central log could not name
--    anyone. One row per event, written by the service in the transaction of the event and tied to it by its digest. Append-only.
-- 3. Indexes for the reader of the central log, which asks for the newest events of a facility.
-- No existing row is touched. Apply before the clinical service of the same release; the earlier service keeps working. Grants and policies: R1280.
BEGIN;
-- ---------------------------------------------------------------- 1. ward, reception, attachments and settings
-- Arguments: module, operation, person columns (first one filled), patient column, command column, column whose value completes the operation name.
-- An empty argument means "none". Runs with the caller's rights, so the row policies of safety_command_audit apply.
CREATE FUNCTION clinical_change_audited() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $f$
DECLARE
 r jsonb := to_jsonb(NEW);
 who uuid := NULLIF(current_setting('app.actor_id', true), '')::uuid;
 patient uuid;
 command uuid;
 col text;
BEGIN
 -- The signed-in person of the transaction. A maintenance connection has none: then the person the row itself names.
 IF who IS NULL THEN
  FOREACH col IN ARRAY string_to_array(TG_ARGV[2], ',') LOOP
   who := COALESCE(who, NULLIF(r ->> col, '')::uuid);
  END LOOP;
 END IF;
 IF TG_ARGV[3] <> '' THEN
  -- As in V051: an identifier that is no patient of this hospital is not stored; the command identifier still leads to the row.
  SELECT p.patient_id INTO patient FROM patient_master_index p WHERE p.tenant_id = NEW.tenant_id AND p.patient_id = (r ->> TG_ARGV[3])::uuid;
 END IF;
 IF TG_ARGV[4] <> '' THEN command := NULLIF(r ->> TG_ARGV[4], '')::uuid; END IF;
 INSERT INTO safety_command_audit (tenant_id, facility_id, audit_id, patient_id, module, operation, actor_id, command_id, authorization_ref, outcome)
 VALUES (NEW.tenant_id, NEW.facility_id, gen_random_uuid(), patient, TG_ARGV[0],
  TG_ARGV[1] || CASE WHEN TG_ARGV[5] = '' THEN '' ELSE '_' || lower(r ->> TG_ARGV[5]) END, who, command, 'STAFF-JOB-RIGHT', 'OK');
 RETURN NULL;
END
$f$;
REVOKE ALL ON FUNCTION clinical_change_audited() FROM PUBLIC;
CREATE TRIGGER y_command_audit_added AFTER INSERT ON note_attachment_refs FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M05','attachment.registered','registered_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_scanned AFTER UPDATE ON note_attachment_refs FOR EACH ROW WHEN (OLD.scan_status IS DISTINCT FROM NEW.scan_status)
 EXECUTE FUNCTION clinical_change_audited('M05','attachment.scan_recorded','scanned_by','patient_id','','');
CREATE TRIGGER y_command_audit_consent AFTER UPDATE ON note_attachment_refs FOR EACH ROW WHEN (OLD.consent_withdrawn_at IS DISTINCT FROM NEW.consent_withdrawn_at)
 EXECUTE FUNCTION clinical_change_audited('M05','attachment.consent_withdrawn','consent_withdrawn_by','patient_id','','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON nurse_shift_assignments FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','nurse_shift.assigned','assigned_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON nurse_shift_assignment_ends FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','nurse_shift.ended','ended_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON ward_round_frequency_proposals FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','ward.round_frequency','proposed_by','','propose_command_id','status');
CREATE TRIGGER y_command_audit_decided AFTER UPDATE ON ward_round_frequency_proposals FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION clinical_change_audited('M04','ward.round_frequency','confirmed_by,withdrawn_by','','confirm_command_id','status');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON ward_rounds FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','ward.round_recorded','recorded_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON ward_bed_markers FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','bed.markers_set','changed_by','','','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON adt_discharge_plan_lines FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','stay.discharge_plan_recorded','recorded_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON adt_fluid_balance_entries FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','stay.fluid_balance_recorded','recorded_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON adt_stay_details FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','stay.details_recorded','recorded_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON ward_transfer_details FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','stay.transfer_details_recorded','recorded_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON adt_ward_list_settings FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','settings.ward_list_changed','changed_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON adt_ward_observation_settings FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','settings.ward_observation','changed_by','','command_id','kind');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON ward_task_rule_events FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M04','settings.ward_task_rule','actor_id','','command_id','action');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON triage_acuity_policy_versions FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M03','settings.acuity_policy','proposed_by','','command_id','status');
CREATE TRIGGER y_command_audit_decided AFTER UPDATE ON triage_acuity_policy_versions FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION clinical_change_audited('M03','settings.acuity_policy','retired_by,reviewed_by','','','status');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_identity_proof_settings FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','settings.identity_proof_changed','changed_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_reception_settings FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','settings.reception_changed','changed_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_reception_day_steps FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','reception.day_step_done','actor_id','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_death_marks FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','patient.death_mark','recorded_by','patient_id','','state');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_unmerge_requests FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','patient.unmerge','requested_by','source_patient_id','','status');
CREATE TRIGGER y_command_audit_decided AFTER UPDATE ON patient_unmerge_requests FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
 EXECUTE FUNCTION clinical_change_audited('M01','patient.unmerge','decided_by','source_patient_id','','status');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_identity_proofs FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','patient.identity_proof_issued','actor_id','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON patient_identity_proof_revocations FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M01','patient.identity_proof_revoked','revoked_by','patient_id','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON clinical_workflow_rules FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('PLATFORM','settings.workflow_rule_changed','changed_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON clinical_order_flow_settings FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('PLATFORM','settings.order_flow_changed','changed_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON medication_round_times FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('M08','settings.round_times_changed','changed_by','','command_id','');
CREATE TRIGGER y_command_audit_added AFTER INSERT ON clinical_outbox_resends FOR EACH ROW
 EXECUTE FUNCTION clinical_change_audited('PLATFORM','handoff.sent_again','requested_by','','','');

-- ---------------------------------------------------------------- 2. triage
CREATE TABLE triage_command_audit (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 audit_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 case_id uuid NOT NULL,
 revision integer NOT NULL CHECK (revision >= 1),
 command_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 operation text NOT NULL CHECK (operation ~ '^[a-z][a-z0-9_.]{2,63}$'),
 -- The digest of the hash-chained triage event this row belongs to.
 event_digest text NOT NULL CHECK (event_digest ~ '^[0-9a-f]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, facility_id, audit_id),
 UNIQUE (tenant_id, facility_id, patient_id, case_id, revision),
 FOREIGN KEY (tenant_id, facility_id, patient_id, case_id, revision)
  REFERENCES medicuria_triage_secure_events_quarantine (tenant_id, facility_id, patient_id, case_id, revision)
);
CREATE FUNCTION triage_command_audit_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $f$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the triage audit is append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM medicuria_triage_secure_events_quarantine e WHERE e.tenant_id = NEW.tenant_id AND e.facility_id = NEW.facility_id
   AND e.patient_id = NEW.patient_id AND e.case_id = NEW.case_id AND e.revision = NEW.revision AND e.command_id = NEW.command_id
   AND e.event_digest = NEW.event_digest) THEN
  RAISE EXCEPTION 'a triage audit row belongs to its triage event' USING ERRCODE = '23514';
 END IF;
 NEW.occurred_at := transaction_timestamp();
 RETURN NEW;
END
$f$;
REVOKE ALL ON FUNCTION triage_command_audit_guard() FROM PUBLIC;
CREATE TRIGGER triage_command_audit_guard BEFORE INSERT OR UPDATE OR DELETE ON triage_command_audit FOR EACH ROW EXECUTE FUNCTION triage_command_audit_guard();
CREATE TRIGGER triage_command_audit_no_truncate BEFORE TRUNCATE ON triage_command_audit FOR EACH STATEMENT EXECUTE FUNCTION triage_command_audit_guard();
ALTER TABLE triage_command_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE triage_command_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON triage_command_audit FROM PUBLIC;

-- ---------------------------------------------------------------- 3. reading by the central log
CREATE INDEX triage_command_audit_time ON triage_command_audit (tenant_id, facility_id, occurred_at, audit_id);
CREATE INDEX longitudinal_events_time ON medicuria_longitudinal_events_quarantine (tenant_id, facility_id, occurred_at, command_id);
CREATE INDEX imaging_events_time ON imaging_events (tenant_id, facility_id, occurred_at, event_id);
CREATE INDEX clinical_read_audit_time ON clinical_read_audit (tenant_id, facility_id, occurred_at, event_id);
CREATE INDEX safety_command_audit_time ON safety_command_audit (tenant_id, facility_id, occurred_at, audit_id);
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
