-- M03, reception: an emergency that pays later is recorded with its reason.
-- The check of V521 on that reason held a pattern the database cannot read (the closing bracket of the control-character class stood after
-- the two angle brackets), so every reason was refused with an error and reception could not send such a patient on. Same rule, written
-- correctly: 1 to 200 characters, no blank ends, no control character and no angle bracket.
-- No stored row can hold a reason written under the old check, so the new one is validated at once.
ALTER TABLE consultation_arrivals DROP CONSTRAINT IF EXISTS consultation_arrivals_pay_later_reason_check;
ALTER TABLE consultation_arrivals ADD CONSTRAINT consultation_arrivals_pay_later_reason_check
  CHECK (pay_later_reason IS NULL OR (length(btrim(pay_later_reason)) BETWEEN 1 AND 200 AND pay_later_reason = btrim(pay_later_reason) AND pay_later_reason !~ '[[:cntrl:]<>]'));
