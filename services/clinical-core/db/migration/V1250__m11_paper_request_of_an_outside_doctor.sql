-- MEDICURIA V1250 - M11: a paper request of a doctor who does not work here. Additive.
-- The laboratory desk (right lab:outside_request) writes the doctor's name and telephone on the order, because that doctor has no account and must be
-- telephoned with a serious result. Written once at POST orders by org.medicuria.laboratory.LabOrderService.createOrder; the runtime role has no UPDATE
-- on these columns (R091 grants columns by name), so they never change afterwards. The order carries a visit id of its own (derived from the command):
-- a visit for the laboratory only, which opens no consultation. Payment before the sample (V1249) applies as for every outpatient.
BEGIN;
ALTER TABLE lab_orders
 ADD COLUMN outside_doctor_name text CHECK (outside_doctor_name IS NULL OR (outside_doctor_name = btrim(outside_doctor_name) AND length(outside_doctor_name) BETWEEN 2 AND 120)),
 ADD COLUMN outside_doctor_phone text CHECK (outside_doctor_phone IS NULL OR outside_doctor_phone ~ '^\+?[0-9][0-9 ().-]{5,29}$'),
 ADD CONSTRAINT lab_orders_outside_doctor_ck CHECK ((outside_doctor_name IS NULL) = (outside_doctor_phone IS NULL));
COMMIT;
