-- MEDICURIA V041 - M04 encounter outcome model: discharge, leave-against-advice, death and admission cancellation as DISTINCT, maker-checker states.
-- Additive only, authority-free (policies/grants in db/runtime-authority/R041). One outcome per encounter; a confirmed outcome is final.
-- This records the workflow state and who proposed/confirmed it. It does NOT decide clinical eligibility: each outcome is proposed by one actor and
-- must be confirmed by a different actor holding the matching capability (death needs its own). Synthetic-fixture tested only.

CREATE TABLE encounter_outcomes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 outcome_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('DISCHARGED','LEFT_AGAINST_ADVICE','DECEASED','ADMISSION_CANCELLED')),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 500),
 status text NOT NULL CHECK (status IN ('PROPOSED','CONFIRMED','WITHDRAWN')),
 propose_command_id uuid NOT NULL,
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 confirm_command_id uuid,
 confirmed_by uuid,
 confirmed_at timestamptz,
 withdrawn_by uuid,
 withdrawn_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, outcome_id),
 UNIQUE (tenant_id, facility_id, propose_command_id),
 UNIQUE (tenant_id, facility_id, confirm_command_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((status = 'CONFIRMED') = (confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL AND confirm_command_id IS NOT NULL)),
 CHECK ((status = 'WITHDRAWN') = (withdrawn_at IS NOT NULL AND withdrawn_by IS NOT NULL)),
 CHECK (confirmed_by IS NULL OR confirmed_by <> proposed_by)
);
-- one live (proposed or confirmed) outcome per encounter; a withdrawn proposal frees the slot
CREATE UNIQUE INDEX encounter_one_live_outcome ON encounter_outcomes(tenant_id, facility_id, encounter_id) WHERE status <> 'WITHDRAWN';

ALTER TABLE encounter_outcomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE encounter_outcomes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON encounter_outcomes FROM PUBLIC;

CREATE FUNCTION encounter_outcomes_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'encounter outcomes are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'PROPOSED' THEN RAISE EXCEPTION 'a confirmed or withdrawn outcome is final' USING ERRCODE = '23514'; END IF;
 IF NEW.tenant_id <> OLD.tenant_id OR NEW.facility_id <> OLD.facility_id OR NEW.outcome_id <> OLD.outcome_id OR NEW.encounter_id <> OLD.encounter_id
    OR NEW.patient_id <> OLD.patient_id OR NEW.outcome <> OLD.outcome OR NEW.reason <> OLD.reason OR NEW.propose_command_id <> OLD.propose_command_id
    OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at THEN
  RAISE EXCEPTION 'outcome identity is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER encounter_outcomes_guard BEFORE UPDATE OR DELETE ON encounter_outcomes FOR EACH ROW EXECUTE FUNCTION encounter_outcomes_guard();
