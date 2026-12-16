-- MEDICURIA R521 (runtime-authority overlay) - the runtime role may set the visit type, payment intent and pay-later reason of an
-- arrival when staff confirm the identity (V521, the identify update of R484). Apply AFTER V521 and R484. Row policy is R484's.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R521';
 END IF;
END $guard$;
GRANT UPDATE (visit_type,payment_intent,pay_later_reason) ON consultation_arrivals TO medicuria_clinical_runtime;
COMMIT;
