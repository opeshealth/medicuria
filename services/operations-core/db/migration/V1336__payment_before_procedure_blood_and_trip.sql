-- V1336 (M14, M15, M25 with M19): a planned procedure, the blood and the ambulance are paid before they are given (owner decision, 23 December 2026).
-- Three settings of M19, 1 = yes unless a hospital stored 0: procedures_wait_for_payment, transfusions_wait_for_payment, trips_wait_for_payment.
-- The step that waits: a booked case becomes ready for theatre, a reserved unit leaves the blood bank, a vehicle is sent. Later steps never wait.
-- The ground is stamped on the row in the update of that step and never changes afterwards.
--  SETTLED paid or covered; PAYS_LATER admitted, emergency or urgent; NOBODY_TO_BILL no registered patient; BILLING_SILENT billing is not in use, or cannot say now who is an emergency;
--  NOT_ASKED the hospital switched the setting off; OVERRIDE a person went on, with a reason;
--  NOT_RECORDED written by this database when the service sent no ground. Only an operations service from before this file does that: it keeps releasing
--  blood, above all in an emergency, preparing cases and sending vehicles, and what it did can be found afterwards.
-- Rows that passed the step before V1336 keep an empty ground. The service before this one keeps working.
BEGIN;
DO $add$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['m14_cases','blood_reservations','transport_register_cases'] LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ADD COLUMN payment_basis varchar(16), ADD COLUMN payment_state varchar(16), ADD COLUMN payment_reason varchar(500), '
   'ADD CONSTRAINT %I CHECK((payment_basis IS NULL OR payment_basis IN(''SETTLED'',''PAYS_LATER'',''NOBODY_TO_BILL'',''BILLING_SILENT'',''NOT_ASKED'',''OVERRIDE'',''NOT_RECORDED'')) '
   'AND (payment_basis IS DISTINCT FROM ''SETTLED'' OR payment_state IS NOT NULL) '
   'AND (payment_basis IS NOT DISTINCT FROM ''OVERRIDE'')=(payment_reason IS NOT NULL) AND (payment_reason IS NULL OR length(btrim(payment_reason))>=3))',t,t||'_payment_ground');
 END LOOP;
END $add$;

-- Arguments: the setting, the column of the state, the state before the step and the state after it.
CREATE FUNCTION medicuria_operations.service_payment_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NOT(to_jsonb(OLD)->>TG_ARGV[1]=TG_ARGV[2] AND to_jsonb(NEW)->>TG_ARGV[1]=TG_ARGV[3]) THEN
  IF ROW(NEW.payment_basis,NEW.payment_state,NEW.payment_reason) IS DISTINCT FROM ROW(OLD.payment_basis,OLD.payment_state,OLD.payment_reason) THEN
   RAISE EXCEPTION 'payment_ground_frozen' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.payment_basis IS NULL THEN NEW.payment_basis:='NOT_RECORDED'; RETURN NEW; END IF;
 -- "Not asked" must match the stored setting; without a stored value the default (asked) applies.
 IF NEW.payment_basis='NOT_ASKED' AND NOT EXISTS(SELECT 1 FROM medicuria_operations.facility_settings s
    WHERE s.cell_id=NEW.cell_id AND s.facility_id=NEW.facility_id AND s.module_id='M19' AND s.setting_key=TG_ARGV[0] AND s.value=to_jsonb(0)) THEN
  RAISE EXCEPTION 'payment_not_checked' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.service_payment_guard() FROM PUBLIC;
CREATE TRIGGER m14_case_payment BEFORE UPDATE ON medicuria_operations.m14_cases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.service_payment_guard('procedures_wait_for_payment','state','BOOKED','PRE_OP_VERIFIED');
CREATE TRIGGER blood_reservation_payment BEFORE UPDATE ON medicuria_operations.blood_reservations
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.service_payment_guard('transfusions_wait_for_payment','status','ACTIVE','ISSUED');
CREATE TRIGGER m25_register_payment BEFORE UPDATE ON medicuria_operations.transport_register_cases
 FOR EACH ROW WHEN (NEW.screen='assign') EXECUTE FUNCTION medicuria_operations.service_payment_guard('trips_wait_for_payment','status','OK','SENT');
COMMIT;
