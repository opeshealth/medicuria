-- MEDICURIA R508 (runtime-authority overlay) - the runtime role may fill the reason for the visit and the triage time of a live ticket (V508)
-- when triage sends a patient who was already queued (registration, a QR check-in): the ticket takes the triage case's values. A new ticket
-- carries them at INSERT (R421). Apply AFTER V508 and R421. Row policies are those of R421: own tenant and facility only.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R508';
 END IF;
END $guard$;
GRANT UPDATE (reason_for_visit,triaged_at) ON consultation_queue_entries TO medicuria_clinical_runtime;
COMMIT;
