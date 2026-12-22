-- MEDICURIA V1329 (M25, additive): the check before a patient is handed over to the receiving hospital is a hospital setting.
--  * Facility setting transport_handover_check (default 0 = off, owner decision of 22 December 2026). On: a patient trip is handed over only with the
--    patient's consent to the transfer and the acceptance of the receiving hospital, both current and not withdrawn (V035). Both proofs can
--    only come from an outside system; staff cannot enter them. Without such a system nobody could hand a patient over, so it is off until
--    a hospital that has one switches it on.
--  * The setting is stamped on the trip when it is handed over (handover_check_required). Until now only the service made this check;
--    this trigger repeats it. It accepts a trip without the two proofs only when the stamp says the check was off and the hospital has not
--    switched it on. An empty stamp (an older service) means the check is required.
--  * Trips that carry no patient (NON_PATIENT, declared when the vehicle is assigned) need no proofs, as before.
-- Trips handed over before V1329 are not touched. The transition and its audit record are written by OperationsStore in the same transaction.
BEGIN;
ALTER TABLE medicuria_operations.transport_assignments ADD COLUMN handover_check_required boolean;
CREATE FUNCTION medicuria_operations.m25_handover_check() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 -- The stamp is written with the handover and never changes afterwards.
 IF NEW.handover_check_required IS DISTINCT FROM OLD.handover_check_required AND NOT(NEW.state='HANDED_OVER' AND OLD.state<>'HANDED_OVER') THEN
  RAISE EXCEPTION 'm25_handover_check_frozen' USING ERRCODE='23514'; END IF;
 IF NEW.state<>'HANDED_OVER' OR OLD.state='HANDED_OVER' OR NEW.transfer_kind='NON_PATIENT' THEN RETURN NEW; END IF;
 IF NEW.handover_check_required IS FALSE THEN
  IF EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id
     AND s.module_id='M25' AND s.setting_key='transport_handover_check' AND s.value=to_jsonb(1)) THEN
   RAISE EXCEPTION 'm25_handover_check_required' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF (SELECT count(DISTINCT p.proof_kind) FROM medicuria_operations.transport_transfer_proofs p WHERE p.cell_id=NEW.cell_id AND p.facility_id=NEW.facility_id
    AND p.trip_ref=NEW.item_id AND p.proof_kind IN('PATIENT_TRANSFER_CONSENT','RECEIVING_FACILITY_ACCEPTANCE') AND p.revoked_at IS NULL
    AND p.valid_from<=clock_timestamp() AND p.valid_until>clock_timestamp())<>2 THEN
  RAISE EXCEPTION 'm25_handover_proofs_missing' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m25_handover_check BEFORE UPDATE ON medicuria_operations.transport_assignments
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m25_handover_check();
REVOKE ALL ON FUNCTION medicuria_operations.m25_handover_check() FROM PUBLIC;
COMMIT;
