-- MEDICURIA V488 - M03 consultation: a readable record of each patient held before a doctor's queue (owner flow 2026-12-09, steps 4-5).
-- Registration (or a QR check-in, or triage) assigns a patient to a consultation point. A routine patient waits until the triage assessment
-- with vital signs is signed and the visit is cleared for payment; until then the request is held. Until now the hold lived only in the
-- clinical outbox, which the runtime role may insert into but never read, so signing triage could not move the patient at once: the
-- outbox relay found it on its next pass. This table keeps the same request by reference only (patient, point, triage case, visit), so the
-- triage sign hook can release it in the same moment, and the relay closes it when it queues the patient.
-- No clinical content, no name, no free text. One open hold per patient and point. Rows are never deleted: release is a single update that
-- records who released it, when, how and which queue entry it became. Tenant and facility come from the server-bound settings (R488).
-- Rollback: DROP TABLE consultation_held_requests; DROP FUNCTION consultation_held_requests_guard();
CREATE TABLE consultation_held_requests (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 hold_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 point_id uuid NOT NULL,
 source text NOT NULL CHECK (source IN ('SCAN','TRIAGE','REGISTRATION')),
 triage_case_id uuid,
 encounter_id uuid,
 waiting_reason text NOT NULL CHECK (waiting_reason IN ('AWAITING_TRIAGE','AWAITING_VITALS','AWAITING_PAYMENT')),
 held_by uuid NOT NULL,
 held_at timestamptz NOT NULL,
 released_by uuid,
 released_at timestamptz,
 release_outcome text CHECK (release_outcome IS NULL OR release_outcome IN ('QUEUED','NOT_NEEDED')),
 release_entry_id uuid,
 PRIMARY KEY (tenant_id, facility_id, hold_id),
 FOREIGN KEY (tenant_id, facility_id, point_id) REFERENCES consultation_points(tenant_id, facility_id, point_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((released_at IS NULL) = (released_by IS NULL) AND (released_at IS NULL) = (release_outcome IS NULL)),
 CHECK (release_entry_id IS NULL OR release_outcome = 'QUEUED'),
 CHECK (released_at IS NULL OR released_at >= held_at)
);
-- One open hold per patient and point; a repeat assignment refreshes nothing and is not duplicated.
CREATE UNIQUE INDEX consultation_held_requests_open ON consultation_held_requests (tenant_id, facility_id, patient_id, point_id) WHERE released_at IS NULL;
CREATE INDEX consultation_held_requests_patient ON consultation_held_requests (tenant_id, facility_id, patient_id) WHERE released_at IS NULL;
-- Only the release columns may change, once.
CREATE FUNCTION consultation_held_requests_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'consultation holds are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.released_at IS NOT NULL THEN RAISE EXCEPTION 'a released consultation hold is final' USING ERRCODE = '23514'; END IF;
 IF (NEW.tenant_id, NEW.facility_id, NEW.hold_id, NEW.patient_id, NEW.point_id, NEW.source, NEW.triage_case_id, NEW.encounter_id, NEW.waiting_reason, NEW.held_by, NEW.held_at)
  IS DISTINCT FROM (OLD.tenant_id, OLD.facility_id, OLD.hold_id, OLD.patient_id, OLD.point_id, OLD.source, OLD.triage_case_id, OLD.encounter_id, OLD.waiting_reason, OLD.held_by, OLD.held_at) THEN
  RAISE EXCEPTION 'only the release of a consultation hold may be recorded' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER consultation_held_requests_guard BEFORE UPDATE OR DELETE ON consultation_held_requests FOR EACH ROW EXECUTE FUNCTION consultation_held_requests_guard();
ALTER TABLE consultation_held_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_held_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_held_requests FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
