-- M13 V574: the pharmacist's question really reaches the doctor. Additive.
-- doctor_told_at: when the medication service (M08) took the notice that goes to the prescriber's messages. Set once, by the application, after the question
-- is saved; NULL = the doctor was not told yet and the pharmacist is shown that, with a button to send it again. The question itself stays as asked.
BEGIN;
ALTER TABLE medicuria_pharmacy.order_questions ADD COLUMN doctor_told_at timestamptz;
CREATE OR REPLACE FUNCTION medicuria_pharmacy.guard_order_question() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'order questions are never deleted' USING ERRCODE = '42501'; END IF;
 IF (NEW.question_id,NEW.cell_id,NEW.facility_id,NEW.order_ref,NEW.dispense_id,NEW.patient_ref,NEW.reason_code,NEW.message,NEW.asked_by,NEW.asked_at)
    IS DISTINCT FROM (OLD.question_id,OLD.cell_id,OLD.facility_id,OLD.order_ref,OLD.dispense_id,OLD.patient_ref,OLD.reason_code,OLD.message,OLD.asked_by,OLD.asked_at) THEN
  RAISE EXCEPTION 'a question, as asked, is immutable' USING ERRCODE = '23514';
 END IF;
 -- The only change besides the answer: the notice reached the doctor's messages. Everything else of the row stays the same, so the answer cannot slip in here.
 IF OLD.doctor_told_at IS DISTINCT FROM NEW.doctor_told_at THEN
  IF OLD.doctor_told_at IS NOT NULL
     OR (NEW.status,NEW.reply_text,NEW.replied_by,NEW.replied_at) IS DISTINCT FROM (OLD.status,OLD.reply_text,OLD.replied_by,OLD.replied_at) THEN
   RAISE EXCEPTION 'the notice to the doctor is recorded once' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF OLD.status <> 'OPEN' OR NEW.status <> 'REPLIED' THEN
  RAISE EXCEPTION 'invalid question transition % -> %',OLD.status,NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
COMMIT;
