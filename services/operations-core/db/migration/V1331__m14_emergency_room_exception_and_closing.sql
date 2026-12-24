-- MEDICURIA V1331 (M14, additive): three theatre situations that had no way out.
--  1. Facility setting theatre_exception_before_confirmation (default 1 = yes): in an emergency the readiness review may use a consent
--     exception that the second person has not confirmed yet. The confirmation is still asked within theatre_consent_exception_confirm_hours
--     and stays possible at any time afterwards; the review row says that it was still waiting. 0: the confirmation comes first, as before.
--     An exception for a part of the safety checklist keeps needing the second person first.
--  2. Facility setting theatre_emergency_may_displace (default 1 = yes): an emergency may take a room that a planned case holds. The planned
--     case keeps its state and its checks and waits for a new time (displaced_at, by which case, why). It never displaces an operation that
--     is under way or another emergency. A case already checked may also be given another room or time.
--  3. m14_case_closures: how a case ended when the patient does not leave recovery for a ward in the usual way (died, intensive care, other
--     hospital, operation abandoned). It closes the case without the recovery criteria and without a ward handover. The closing counts and the
--     sign-out are still needed, because the case must be in recovery; only a death on the table closes a case during the operation.
BEGIN;
ALTER TABLE medicuria_operations.m14_readiness_reviews ADD COLUMN exception_unconfirmed boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_operations.m14_cases
 ADD COLUMN displaced_at timestamptz, ADD COLUMN displaced_by_case uuid, ADD COLUMN displace_reason varchar(500),
 ADD CONSTRAINT m14_case_displaced_shape CHECK((displaced_at IS NULL)=(displaced_by_case IS NULL) AND (displaced_at IS NULL)=(displace_reason IS NULL)
  AND (displaced_by_case IS NULL OR displaced_by_case<>case_id));

CREATE TABLE medicuria_operations.m14_case_closures(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, case_id uuid NOT NULL,
 outcome varchar(16) NOT NULL CHECK(outcome IN('DIED','INTENSIVE_CARE','TRANSFERRED','ABANDONED')),
 note varchar(1000) NOT NULL CHECK(length(btrim(note))>=3),
 closed_by uuid NOT NULL, closed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,case_id),
 FOREIGN KEY(cell_id,facility_id,case_id) REFERENCES medicuria_operations.m14_cases(cell_id,facility_id,case_id)
);
CREATE FUNCTION medicuria_operations.m14_case_closure_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE st varchar;
BEGIN
 SELECT c.state INTO st FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.case_id;
 IF NOT COALESCE(st='RECOVERY' OR (st='IN_PROCEDURE' AND NEW.outcome='DIED'),false) THEN RAISE EXCEPTION 'm14_closure_wrong_case_state'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m14_case_closure_guard BEFORE INSERT ON medicuria_operations.m14_case_closures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_case_closure_guard();
CREATE TRIGGER m14_case_closure_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m14_case_closures FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
CREATE TRIGGER m14_case_closure_no_truncate BEFORE TRUNCATE ON medicuria_operations.m14_case_closures FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m14_forbid_mutation();
ALTER TABLE medicuria_operations.m14_case_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m14_case_closures FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m14_case_closures FROM PUBLIC;
CREATE POLICY m14_scoped ON medicuria_operations.m14_case_closures FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m14_case_closures TO medicuria_operations_runtime;
REVOKE ALL ON FUNCTION medicuria_operations.m14_case_closure_guard() FROM PUBLIC;

-- Same function as V082; only the unconfirmed consent exception is new.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_review_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE c medicuria_operations.m14_cases%ROWTYPE; confirmed boolean;
BEGIN
 SELECT * INTO c FROM medicuria_operations.m14_cases WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND case_id=NEW.case_id;
 IF c.state<>'BOOKED' THEN RAISE EXCEPTION 'm14_review_wrong_case_state'; END IF;
 IF NEW.confirmed_laterality<>c.laterality THEN RAISE EXCEPTION 'm14_site_mismatch'; END IF;
 IF NEW.consent_proof_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_consent_proofs p WHERE p.proof_id=NEW.consent_proof_id
    AND p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id AND p.case_id=NEW.case_id AND p.revoked_at IS NULL
    AND clock_timestamp()>=p.valid_from AND clock_timestamp()<p.valid_until) THEN RAISE EXCEPTION 'm14_consent_proof_invalid'; END IF;
 NEW.exception_unconfirmed:=false;
 IF NEW.consent_exception_id IS NOT NULL THEN
  SELECT x.approved_by IS NOT NULL INTO confirmed FROM medicuria_operations.m14_emergency_exceptions x WHERE x.exception_id=NEW.consent_exception_id
   AND x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.case_id=NEW.case_id AND x.scope='CONSENT';
  IF confirmed IS NULL THEN RAISE EXCEPTION 'm14_consent_exception_not_approved'; END IF;
  IF NOT confirmed THEN
   -- Without a stored value the default (accepted, confirmed afterwards) applies.
   IF EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.module_id='M14' AND s.setting_key='theatre_exception_before_confirmation' AND s.value=to_jsonb(0)) THEN
    RAISE EXCEPTION 'm14_consent_exception_not_approved'; END IF;
   NEW.exception_unconfirmed:=true;
  END IF;
 END IF;
 IF medicuria_operations.m14_phase_status(NEW.cell_id,NEW.facility_id,NEW.case_id,'SIGN_IN')<>'OK' THEN RAISE EXCEPTION 'm14_sign_in_not_complete'; END IF;
 RETURN NEW;
END $f$;

-- Same function as V081; new: a checked case may change its slot, a displaced case holds no room and cannot start, a death on the table completes.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_case_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE cfg medicuria_operations.m14_config_entries%ROWTYPE; slot_changed boolean:=false;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm14_case_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'PROPOSED' OR NEW.version<>1 OR NEW.room_code IS NOT NULL OR NEW.displaced_at IS NOT NULL THEN RAISE EXCEPTION 'm14_case_must_start_proposed'; END IF;
 ELSE
  IF ROW(NEW.case_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.procedure_code,NEW.laterality,NEW.surgeon_id,NEW.priority,NEW.booked_by,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.case_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.procedure_code,OLD.laterality,OLD.surgeon_id,OLD.priority,OLD.booked_by,OLD.created_at) THEN
   RAISE EXCEPTION 'm14_case_identity_frozen'; END IF;
  IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'm14_case_version_must_increment'; END IF;
  IF NOT ((OLD.state='PROPOSED' AND NEW.state IN('BOOKED','CANCELLED')) OR (OLD.state='BOOKED' AND NEW.state IN('BOOKED','PRE_OP_VERIFIED','CANCELLED'))
       OR (OLD.state='PRE_OP_VERIFIED' AND NEW.state IN('PRE_OP_VERIFIED','IN_PROCEDURE','CANCELLED')) OR (OLD.state='IN_PROCEDURE' AND NEW.state IN('RECOVERY','COMPLETED'))
       OR (OLD.state='RECOVERY' AND NEW.state='COMPLETED')) THEN
   RAISE EXCEPTION 'm14_invalid_case_transition'; END IF;
  slot_changed:=ROW(NEW.room_code,NEW.scheduled_start,NEW.scheduled_end) IS DISTINCT FROM ROW(OLD.room_code,OLD.scheduled_start,OLD.scheduled_end);
  IF slot_changed AND NOT (OLD.state IN('PROPOSED','BOOKED') OR (OLD.state='PRE_OP_VERIFIED' AND NEW.state='PRE_OP_VERIFIED')) THEN
   RAISE EXCEPTION 'm14_case_slot_frozen'; END IF;
  IF OLD.displaced_at IS NULL AND NEW.displaced_at IS NOT NULL THEN
   IF NEW.state<>OLD.state OR OLD.state NOT IN('BOOKED','PRE_OP_VERIFIED') OR NEW.priority='EMERGENCY' OR slot_changed THEN RAISE EXCEPTION 'm14_displace_not_allowed'; END IF;
   IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.case_id=NEW.displaced_by_case
      AND c.priority='EMERGENCY' AND c.state IN('PROPOSED','BOOKED','PRE_OP_VERIFIED')) THEN RAISE EXCEPTION 'm14_displace_not_allowed'; END IF;
   -- Without a stored value the default (an emergency may displace) applies.
   IF EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
      AND s.module_id='M14' AND s.setting_key='theatre_emergency_may_displace' AND s.value=to_jsonb(0)) THEN RAISE EXCEPTION 'm14_displace_not_allowed'; END IF;
  ELSIF NEW.displaced_at IS NOT NULL AND ROW(NEW.displaced_at,NEW.displaced_by_case,NEW.displace_reason) IS DISTINCT FROM ROW(OLD.displaced_at,OLD.displaced_by_case,OLD.displace_reason) THEN
   RAISE EXCEPTION 'm14_case_slot_frozen'; END IF;
  IF NEW.displaced_at IS NOT NULL AND NEW.state='IN_PROCEDURE' THEN RAISE EXCEPTION 'm14_case_waits_for_a_new_time'; END IF;
  NEW.updated_at=clock_timestamp();
 END IF;
 IF TG_OP='INSERT' OR NEW.procedure_code IS DISTINCT FROM OLD.procedure_code THEN
  SELECT * INTO cfg FROM medicuria_operations.m14_config_entries WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND kind='PROCEDURE' AND code=NEW.procedure_code AND status='ACTIVE';
  IF NOT FOUND THEN RAISE EXCEPTION 'm14_procedure_not_configured'; END IF;
  IF cfg.requires_laterality AND NEW.laterality='NOT_APPLICABLE' THEN RAISE EXCEPTION 'm14_laterality_required'; END IF;
 END IF;
 IF NEW.state='BOOKED' OR (NEW.state='PRE_OP_VERIFIED' AND slot_changed) THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_config_entries WHERE cell_id=NEW.cell_id AND facility_id=NEW.facility_id AND kind='ROOM' AND code=NEW.room_code AND status='ACTIVE') THEN
   RAISE EXCEPTION 'm14_room_not_configured'; END IF;
 END IF;
 IF NEW.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') AND NEW.displaced_at IS NULL THEN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.cell_id::text||NEW.facility_id::text||NEW.room_code,14));
  IF EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.room_code=NEW.room_code
     AND c.case_id<>NEW.case_id AND c.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') AND c.displaced_at IS NULL
     AND c.scheduled_start<NEW.scheduled_end AND NEW.scheduled_start<c.scheduled_end) THEN
   RAISE EXCEPTION 'm14_room_conflict'; END IF;
 END IF;
 RETURN NEW;
END $f$;

-- Same function as V1072; a displaced case holds no room.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_case_turnover_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE gap interval;
BEGIN
 IF NEW.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') AND NEW.displaced_at IS NULL AND COALESCE(NEW.turnover_minutes,0)>0 AND NEW.room_code IS NOT NULL THEN
  gap:=make_interval(mins=>NEW.turnover_minutes);
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.cell_id::text||NEW.facility_id::text||NEW.room_code,14));
  IF EXISTS(SELECT 1 FROM medicuria_operations.m14_cases c WHERE c.cell_id=NEW.cell_id AND c.facility_id=NEW.facility_id AND c.room_code=NEW.room_code
     AND c.case_id<>NEW.case_id AND c.state IN('BOOKED','PRE_OP_VERIFIED','IN_PROCEDURE') AND c.displaced_at IS NULL
     AND c.scheduled_start<NEW.scheduled_end+gap AND NEW.scheduled_start<c.scheduled_end+gap) THEN
   RAISE EXCEPTION 'm14_room_turnover_conflict'; END IF;
 END IF;
 RETURN NEW;
END $f$;

-- Same function as V1328; a recorded closure completes a case without the ward handover.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_case_gates() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE closed varchar;
BEGIN
 -- The stamp is written when the case becomes ready and never changes afterwards.
 IF NEW.readiness_required IS DISTINCT FROM OLD.readiness_required AND NOT(OLD.state='BOOKED' AND NEW.state='PRE_OP_VERIFIED') THEN
  RAISE EXCEPTION 'm14_case_slot_frozen'; END IF;
 IF NEW.state=OLD.state THEN RETURN NEW; END IF;
 IF NEW.state='PRE_OP_VERIFIED' THEN
  -- A stamp that says "not required" must match the hospital's stored setting; without a stored value the default (required) applies.
  IF NEW.readiness_required IS FALSE AND NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
     AND s.module_id='M14' AND s.setting_key='theatre_readiness_check' AND s.value=to_jsonb(0)) THEN
   RAISE EXCEPTION 'm14_readiness_check_required'; END IF;
  IF COALESCE(NEW.readiness_required,true) AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_readiness_reviews r WHERE r.cell_id=NEW.cell_id AND r.facility_id=NEW.facility_id AND r.case_id=NEW.case_id) THEN
   RAISE EXCEPTION 'm14_gate_readiness_review_missing'; END IF;
 END IF;
 IF NEW.state='IN_PROCEDURE' AND medicuria_operations.m14_phase_status(NEW.cell_id,NEW.facility_id,NEW.case_id,'TIME_OUT')<>'OK' THEN
  RAISE EXCEPTION 'm14_gate_time_out_not_complete'; END IF;
 IF NEW.state='RECOVERY' THEN
  IF NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_operative_outcomes o WHERE o.cell_id=NEW.cell_id AND o.facility_id=NEW.facility_id AND o.case_id=NEW.case_id) THEN
   RAISE EXCEPTION 'm14_gate_outcome_missing'; END IF;
  IF medicuria_operations.m14_phase_status(NEW.cell_id,NEW.facility_id,NEW.case_id,'SIGN_OUT')<>'OK' THEN RAISE EXCEPTION 'm14_gate_sign_out_not_complete'; END IF;
 END IF;
 IF NEW.state='COMPLETED' THEN
  SELECT x.outcome INTO closed FROM medicuria_operations.m14_case_closures x WHERE x.cell_id=NEW.cell_id AND x.facility_id=NEW.facility_id AND x.case_id=NEW.case_id;
  IF OLD.state='IN_PROCEDURE' AND closed IS DISTINCT FROM 'DIED' THEN RAISE EXCEPTION 'm14_invalid_case_transition'; END IF;
  IF closed IS NULL AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_handovers h WHERE h.cell_id=NEW.cell_id AND h.facility_id=NEW.facility_id AND h.case_id=NEW.case_id) THEN
   RAISE EXCEPTION 'm14_gate_handover_missing'; END IF;
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
