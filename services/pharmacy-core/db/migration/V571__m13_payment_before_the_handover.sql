-- MEDICURIA M13 V571 (additive): an outpatient pays before a medicine is handed over (setting DISPENSING/MEDICINES_WAIT_FOR_PAYMENT, on until a hospital
-- switches it off). Preparing never waits.
--  1. handovers: whether the setting asked for payment, why the medicine could be given (payment_basis), and the reason when somebody decided to give
--     it unpaid. A hand-over that had to be paid cannot be written without one of the accepted grounds.
--       SETTLED       the cashier has the money, or an insurer, credit or exemption covers it
--       PAYS_LATER    admitted now, an emergency, or an urgent order
--       NOT_ANSWERED  billing did not answer: care goes on and the medicine stays to be paid
--       OVERRIDDEN    given unpaid for a written reason
--       NOT_ASKED     the hospital does not ask for payment first
--  2. Indexes for the reader that brings prescriptions to the cashier in the order they changed (operations V1335).
-- Existing rows keep null: they were given before this rule. No new table, so no new grant. Rollback: an older service ignores the columns.
BEGIN;
ALTER TABLE medicuria_pharmacy.handovers
 ADD COLUMN payment_required boolean,
 ADD COLUMN payment_basis varchar(16) CHECK(payment_basis IS NULL OR payment_basis IN ('SETTLED','PAYS_LATER','NOT_ANSWERED','OVERRIDDEN','NOT_ASKED')),
 ADD COLUMN payment_override_reason varchar(400) CHECK(payment_override_reason IS NULL OR length(btrim(payment_override_reason)) >= 3),
 ADD CONSTRAINT handovers_payment_ground CHECK((payment_required IS NULL) = (payment_basis IS NULL) AND (payment_required IS NOT TRUE OR payment_basis <> 'NOT_ASKED')),
 ADD CONSTRAINT handovers_payment_override CHECK((payment_basis IS NOT DISTINCT FROM 'OVERRIDDEN') = (payment_override_reason IS NOT NULL));
CREATE INDEX order_feed_changed ON medicuria_pharmacy.order_feed(cell_id,facility_id,updated_at,order_ref);
CREATE INDEX dispenses_changed ON medicuria_pharmacy.dispenses(cell_id,facility_id,status_changed_at,order_ref);
CREATE INDEX dispenses_given_in_error ON medicuria_pharmacy.dispenses(cell_id,facility_id,given_in_error_at) WHERE given_in_error_at IS NOT NULL;
CREATE INDEX not_supplied_changed ON medicuria_pharmacy.not_supplied_records(cell_id,facility_id,recorded_at,order_ref);
COMMIT;
