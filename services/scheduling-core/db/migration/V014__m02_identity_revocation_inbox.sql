-- Medicuria M02 V014 - M01 identity revocations reach this service's copy of patient proofs. Forward-only; V001, V006 and V013 are not edited.
-- When M01 merges a patient or reverses a merge it revokes its own proofs (clinical V207) and sends one event per patient. The M01 relay calls
-- /patient-proofs/revocations; the runtime role may only set revoked_at, once, on a proof of its own facility (proof_guard keeps every other column).
-- Rollback: REVOKE UPDATE(revoked_at) ON medicuria_schedule.patient_proofs FROM medicuria_schedule_runtime.
BEGIN;
GRANT UPDATE(revoked_at) ON medicuria_schedule.patient_proofs TO medicuria_schedule_runtime;
COMMIT;
