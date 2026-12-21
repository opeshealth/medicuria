-- MEDICURIA M13 V565 (additive): facts the drawn pharmacy pages show and the service did not keep (drawing 5-pharmacy.html).
--  1. order_feed.received_at (when the prescription first reached the pharmacy) and prescription_no. The prescribing service sends one order for each
--     medicine and no prescription number, so the pharmacy gives one: orders for the same patient that arrive within the hospital's window
--     (setting DISPENSING / PRESCRIPTION_GROUP_MINUTES) share a number. It groups the display only: every order stays its own record. NULL for older rows.
--  2. The reason given when reserved stock is released and when a batch leaves quarantine.
--  3. dispenses.counselling_blocks_handover: stamped when the stock is reserved, from the setting DISPENSING / COUNSELLING_BLOCKS_HANDOVER. The
--     database then refuses the hand-over while counselling for that order is still waiting.
--  4. medicine_reference.medicine_class: the medicine group of the approved hospital reference, for reports and counts by group.
--  5. An index for reading the audit trail of one record (time received, supplier returns).
-- Grants and policies are in runtime-authority R009. No row is changed.
BEGIN;

ALTER TABLE medicuria_pharmacy.order_feed
 ADD COLUMN received_at timestamptz,
 ADD COLUMN prescription_no bigint CHECK(prescription_no IS NULL OR prescription_no >= 1);
CREATE INDEX order_feed_patient_received ON medicuria_pharmacy.order_feed(cell_id,facility_id,patient_ref,received_at DESC);

-- One row for each facility; its row lock gives the numbers one at a time.
CREATE TABLE medicuria_pharmacy.prescription_counters(
 cell_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 last_no bigint NOT NULL DEFAULT 0 CHECK(last_no >= 0),
 PRIMARY KEY(cell_id,facility_id)
);

ALTER TABLE medicuria_pharmacy.batches
 ADD COLUMN quarantine_release_reason varchar(200) CHECK(quarantine_release_reason IS NULL OR length(btrim(quarantine_release_reason)) >= 3);

ALTER TABLE medicuria_pharmacy.dispenses
 ADD COLUMN reservation_release_reason varchar(400) CHECK(reservation_release_reason IS NULL OR length(btrim(reservation_release_reason)) >= 3),
 ADD COLUMN counselling_blocks_handover boolean NOT NULL DEFAULT false;

-- A trigger of its own, beside guard_dispense: the stamp never changes, and it is enforced here as well as in the service.
CREATE FUNCTION medicuria_pharmacy.guard_dispense_counselling() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.counselling_blocks_handover IS DISTINCT FROM OLD.counselling_blocks_handover THEN
  RAISE EXCEPTION 'the counselling rule of a dispense is stamped once' USING ERRCODE = '42501';
 END IF;
 IF OLD.counselling_blocks_handover AND OLD.status = 'AUTHORIZED' AND NEW.status = 'HANDED_OVER' AND EXISTS(
   SELECT 1 FROM medicuria_pharmacy.counselling_records c JOIN medicuria_pharmacy.dispenses d
     ON d.cell_id = c.cell_id AND d.facility_id = c.facility_id AND d.dispense_id = c.dispense_id
   WHERE c.cell_id = NEW.cell_id AND c.facility_id = NEW.facility_id AND c.status = 'WAITING' AND d.order_ref = NEW.order_ref) THEN
  RAISE EXCEPTION 'counselling is still waiting' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER dispenses_counselling_guard BEFORE UPDATE ON medicuria_pharmacy.dispenses
 FOR EACH ROW EXECUTE FUNCTION medicuria_pharmacy.guard_dispense_counselling();

ALTER TABLE medicuria_pharmacy.medicine_reference
 ADD COLUMN medicine_class varchar(80) CHECK(medicine_class IS NULL OR length(btrim(medicine_class)) >= 2);

CREATE INDEX audit_events_aggregate ON medicuria_pharmacy.audit_events(cell_id,facility_id,aggregate_id,action);

-- The new table joins the M39 cell write fence, as V564 did for its own. Idempotent.
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_pharmacy_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_pharmacy_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
