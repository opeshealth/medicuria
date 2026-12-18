-- MEDICURIA V521 - M03 reception identity step 2 (owner's drawn reception workspace, 4-reception.html "Visit and payment"):
-- when staff confirm who an arrival is, the desk records the visit type and the payment intent for THIS visit on the ticket:
-- visit_type NEW_PROBLEM | FOLLOW_UP | EMERGENCY, payment_intent SEND_TO_CASHIER | INSURANCE_CHECKED | EMERGENCY_PAY_LATER,
-- and, for the emergency pay-later choice only, the reason written at the desk. Empty until the identity is confirmed; a ticket
-- registered straight to a named patient keeps them empty: nothing is invented. The codes are closed workflow codes (the service
-- refuses anything else); the words on screen are the drawing's, in English and French. Additive and authority-free; the grant
-- for the identity update is in R521. Rollback: ALTER TABLE consultation_arrivals DROP COLUMN visit_type, DROP COLUMN payment_intent,
-- DROP COLUMN pay_later_reason;
ALTER TABLE consultation_arrivals
 ADD COLUMN visit_type text
  CHECK (visit_type IS NULL OR visit_type IN ('NEW_PROBLEM','FOLLOW_UP','EMERGENCY')),
 ADD COLUMN payment_intent text
  CHECK (payment_intent IS NULL OR payment_intent IN ('SEND_TO_CASHIER','INSURANCE_CHECKED','EMERGENCY_PAY_LATER')),
 ADD COLUMN pay_later_reason text
  CHECK (pay_later_reason IS NULL OR (length(btrim(pay_later_reason)) BETWEEN 1 AND 200 AND pay_later_reason = btrim(pay_later_reason) AND pay_later_reason !~ '[[:cntrl:<>]')),
 ADD CHECK (pay_later_reason IS NULL OR payment_intent = 'EMERGENCY_PAY_LATER'),
 ADD CHECK (payment_intent IS DISTINCT FROM 'EMERGENCY_PAY_LATER' OR pay_later_reason IS NOT NULL);
