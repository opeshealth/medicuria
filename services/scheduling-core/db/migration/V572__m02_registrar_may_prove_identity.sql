-- MEDICURIA M02 V572 - the person who registered a patient may book with their own identity proof when the hospital allows it (M01 setting, clinical V1401).
-- registrar_alone is copied from the proof that M01 signed; this service never decides it. Without the mark every rule of V013 holds as before.
-- Released before or together with clinical-core: an earlier scheduling-core refuses such a proof.
-- Rollback, in one transaction, with the earlier scheduling-core running: restore proof_guard and proof_live of V013 and its m02_local_proof_shape as NOT VALID; the column stays.
BEGIN;
ALTER TABLE medicuria_schedule.patient_proofs ADD COLUMN registrar_alone boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_schedule.patient_proofs DROP CONSTRAINT m02_local_proof_shape;
ALTER TABLE medicuria_schedule.patient_proofs ADD CONSTRAINT m02_local_proof_shape CHECK(
 CASE WHEN issuer='medicuria-m01-local' THEN purpose IS NOT NULL AND presented_by IS NOT NULL AND assurance IS NOT NULL AND intake_until IS NOT NULL
   AND intake_until>valid_from AND intake_until<=valid_from+interval '1 hour' AND valid_until<=valid_from+interval '365 days'
   AND (assurance='VERIFIED')=(co_approved_by IS NOT NULL) AND co_approved_by IS DISTINCT FROM approved_by
   AND (co_approved_by IS NOT NULL OR approved_by<>presented_by OR registrar_alone) AND NOT (registrar_alone AND assurance='VERIFIED')
  ELSE num_nonnulls(purpose,presented_by,co_approved_by,assurance,intake_until)=0 AND NOT registrar_alone END);

-- As V013, and the mark is as fixed as the rest of the proof.
CREATE OR REPLACE FUNCTION medicuria_schedule.proof_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_proof_delete_denied' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(OLD.proof_id::text,2));
 IF ROW(NEW.proof_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.issuer,NEW.approved_by,NEW.valid_from,NEW.created_at,
   NEW.purpose,NEW.presented_by,NEW.co_approved_by,NEW.assurance,NEW.intake_until,NEW.registrar_alone)
 IS DISTINCT FROM ROW(OLD.proof_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.issuer,OLD.approved_by,OLD.valid_from,OLD.created_at,
   OLD.purpose,OLD.presented_by,OLD.co_approved_by,OLD.assurance,OLD.intake_until,OLD.registrar_alone)
 OR NEW.valid_until>OLD.valid_until OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
 THEN RAISE EXCEPTION 'm02_proof_rebinding_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- As V013: the person acting differs from at least one approver, unless the hospital lets the registrar act alone.
CREATE OR REPLACE FUNCTION medicuria_schedule.proof_live(p medicuria_schedule.patient_proofs,actor uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp()
  AND (p.approved_by<>actor OR COALESCE(p.co_approved_by<>actor,false) OR p.registrar_alone) $f$;
GRANT INSERT(registrar_alone) ON medicuria_schedule.patient_proofs TO medicuria_schedule_runtime;
COMMIT;
