-- MEDICURIA V1328 (M14, additive): the readiness check before theatre is a hospital setting.
--  * Facility setting theatre_readiness_check (default 1 = on, as before): a booked case becomes ready for theatre only with a readiness
--    review (identity, site, consent and the sign-in list; V082, V083).
--  * While a hospital sets it to 0, the theatre nurse or the surgeon marks the case ready alone, without the review. The setting is
--    stamped on the case in the same update (readiness_required), and this database accepts a case without a review only when the stamp
--    says the check was off and the stored setting says so too. The step is written to m14_audit_events by M14Service in the same
--    transaction (READINESS_NOT_REQUIRED, who and when).
--  * The time-out, the named team, the first count, the sign-out and the handover stay as they were.
-- Cases moved before V1328 keep an empty stamp, which means the check was required.
BEGIN;
ALTER TABLE medicuria_operations.m14_cases ADD COLUMN readiness_required boolean;

-- Same function as V083; only the readiness rule and the frozen stamp are new.
CREATE OR REPLACE FUNCTION medicuria_operations.m14_case_gates() RETURNS trigger LANGUAGE plpgsql AS $f$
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
 IF NEW.state='COMPLETED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m14_handovers h WHERE h.cell_id=NEW.cell_id AND h.facility_id=NEW.facility_id AND h.case_id=NEW.case_id) THEN
  RAISE EXCEPTION 'm14_gate_handover_missing'; END IF;
 RETURN NEW;
END $f$;
COMMIT;
