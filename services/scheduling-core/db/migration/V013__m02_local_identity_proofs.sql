-- Medicuria M02 V013 - identity proofs issued by Medicuria itself (M01) and redeemed once here. Forward-only; V001 and V003 are not edited.
-- A proof from any other issuer keeps every V001/V003 rule. A local proof adds: purpose, the clerk it was issued to, a short intake window and a second approver.
-- Rollback while no local proof exists, in one transaction: restore proof_guard (V001) and current_proof (V003), drop the waitlist trigger, the policy, the functions and the five columns.
BEGIN;
ALTER TABLE medicuria_schedule.patient_proofs ADD COLUMN purpose varchar(10) CHECK(purpose IN('BOOK','WAITLIST','ARRIVAL')),
 ADD COLUMN presented_by uuid,ADD COLUMN co_approved_by uuid,ADD COLUMN assurance varchar(12) CHECK(assurance IN('VERIFIED','PROVISIONAL')),ADD COLUMN intake_until timestamptz;
ALTER TABLE medicuria_schedule.patient_proofs ADD CONSTRAINT m02_local_proof_shape CHECK(
 CASE WHEN issuer='medicuria-m01-local' THEN purpose IS NOT NULL AND presented_by IS NOT NULL AND assurance IS NOT NULL AND intake_until IS NOT NULL
   AND intake_until>valid_from AND intake_until<=valid_from+interval '1 hour' AND valid_until<=valid_from+interval '365 days'
   AND (assurance='VERIFIED')=(co_approved_by IS NOT NULL) AND co_approved_by IS DISTINCT FROM approved_by AND (co_approved_by IS NOT NULL OR approved_by<>presented_by)
  ELSE num_nonnulls(purpose,presented_by,co_approved_by,assurance,intake_until)=0 END);

CREATE OR REPLACE FUNCTION medicuria_schedule.proof_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm02_proof_delete_denied' USING ERRCODE='23514';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(OLD.proof_id::text,2));
 IF ROW(NEW.proof_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.issuer,NEW.approved_by,NEW.valid_from,NEW.created_at,
   NEW.purpose,NEW.presented_by,NEW.co_approved_by,NEW.assurance,NEW.intake_until)
 IS DISTINCT FROM ROW(OLD.proof_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.issuer,OLD.approved_by,OLD.valid_from,OLD.created_at,
   OLD.purpose,OLD.presented_by,OLD.co_approved_by,OLD.assurance,OLD.intake_until)
 OR NEW.valid_until>OLD.valid_until OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
 THEN RAISE EXCEPTION 'm02_proof_rebinding_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- The person acting must differ from at least one approver. A verified local identity has two, the registrar and the verifier; every other proof has one.
CREATE FUNCTION medicuria_schedule.proof_live(p medicuria_schedule.patient_proofs,actor uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT p.revoked_at IS NULL AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp()
  AND (p.approved_by<>actor OR COALESCE(p.co_approved_by<>actor,false)) $f$;
-- First use, for a new booking or waitlist entry: a local proof serves only its purpose, only for the clerk it was issued to and only inside its intake window.
CREATE FUNCTION medicuria_schedule.proof_intake(cell uuid,facility uuid,proof uuid,actor uuid,wanted text) RETURNS uuid LANGUAGE sql STABLE AS $f$
 SELECT p.patient_ref FROM medicuria_schedule.patient_proofs p WHERE p.cell_id=cell AND p.facility_id=facility AND p.proof_id=proof
  AND medicuria_schedule.proof_live(p,actor) AND (p.purpose IS NULL OR (p.purpose=wanted AND p.presented_by=actor AND p.intake_until>clock_timestamp())) $f$;
-- Later steps on the same appointment: the original proof, unless it was revoked. When it has expired a newer local proof of the same patient replaces it.
CREATE FUNCTION medicuria_schedule.proof_holds(cell uuid,facility uuid,proof uuid,patient uuid,actor uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT EXISTS(SELECT 1 FROM medicuria_schedule.patient_proofs o WHERE o.cell_id=cell AND o.facility_id=facility AND o.proof_id=proof AND o.patient_ref=patient AND o.revoked_at IS NULL
  AND (medicuria_schedule.proof_live(o,actor) OR EXISTS(SELECT 1 FROM medicuria_schedule.patient_proofs n WHERE n.cell_id=cell AND n.facility_id=facility AND n.patient_ref=patient
    AND n.issuer='medicuria-m01-local' AND n.created_at>o.created_at AND medicuria_schedule.proof_live(n,actor)))) $f$;

CREATE OR REPLACE FUNCTION medicuria_schedule.current_proof() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='INSERT' OR NEW.status IN('CONFIRMED','ARRIVED','FULFILLED') OR NEW.slot_id IS DISTINCT FROM OLD.slot_id THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.proof_id::text,2));
  -- An accepted waitlist offer was admitted with its own proof, so its appointment follows the later-step rule.
  IF TG_OP='INSERT' AND NOT EXISTS(SELECT 1 FROM medicuria_schedule.waitlist w WHERE w.cell_id=NEW.cell_id AND w.facility_id=NEW.facility_id AND w.proof_id=NEW.proof_id
    AND w.patient_ref=NEW.patient_ref AND w.status='OFFERED' AND w.offered_slot_id=NEW.slot_id) THEN
   IF medicuria_schedule.proof_intake(NEW.cell_id,NEW.facility_id,NEW.proof_id,NEW.last_actor,'BOOK') IS DISTINCT FROM NEW.patient_ref
   THEN RAISE EXCEPTION 'm02_current_patient_proof_required' USING ERRCODE='23514';END IF;
  ELSIF NOT medicuria_schedule.proof_holds(NEW.cell_id,NEW.facility_id,NEW.proof_id,NEW.patient_ref,NEW.last_actor)
  THEN RAISE EXCEPTION 'm02_current_patient_proof_required' USING ERRCODE='23514';END IF;
 END IF;
 RETURN NEW;
END $f$;
CREATE FUNCTION medicuria_schedule.waitlist_proof() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.proof_id::text,2));
 IF medicuria_schedule.proof_intake(NEW.cell_id,NEW.facility_id,NEW.proof_id,NEW.created_by,'WAITLIST') IS DISTINCT FROM NEW.patient_ref
 THEN RAISE EXCEPTION 'm02_current_patient_proof_required' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m02_waitlist_live_proof BEFORE INSERT ON medicuria_schedule.waitlist FOR EACH ROW EXECUTE FUNCTION medicuria_schedule.waitlist_proof();

-- The runtime may store only a local proof, presented now, and can never revoke, extend or change one. The service checks the M01 signature before it inserts.
CREATE POLICY m02_local_proof_insert ON medicuria_schedule.patient_proofs AS RESTRICTIVE FOR INSERT TO medicuria_schedule_runtime
 WITH CHECK(issuer='medicuria-m01-local' AND valid_from<=clock_timestamp() AND valid_from>clock_timestamp()-interval '5 minutes');
GRANT INSERT(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until,purpose,presented_by,co_approved_by,assurance,intake_until)
 ON medicuria_schedule.patient_proofs TO medicuria_schedule_runtime;
REVOKE ALL ON FUNCTION medicuria_schedule.proof_live(medicuria_schedule.patient_proofs,uuid),medicuria_schedule.proof_intake(uuid,uuid,uuid,uuid,text),
 medicuria_schedule.proof_holds(uuid,uuid,uuid,uuid,uuid),medicuria_schedule.waitlist_proof() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_schedule.proof_live(medicuria_schedule.patient_proofs,uuid),medicuria_schedule.proof_intake(uuid,uuid,uuid,uuid,text),
 medicuria_schedule.proof_holds(uuid,uuid,uuid,uuid,uuid) TO medicuria_schedule_runtime;
COMMIT;
