-- MEDICURIA V1630 (M04, additive): the doctor named on the ward beside the responsible doctor of the visit. The visit answers for the stay everywhere
-- (results, lists, handovers), and a doctor chosen on the ward by a person who may assign becomes the doctor of the visit. A person who may record the
-- stay details but not assign may still name another doctor on the ward, as today: this column then keeps who the visit answered to at that moment, and
-- the ward's entry is shown for as long as the visit still answers to that person. NULL (every stored row) means: the doctor of the visit is shown.
-- The earlier service does not write it. The rights and policies of R820 are on the whole table and cover the column. Undo: U1630.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE adt_stay_details ADD COLUMN visit_doctor_then uuid;
COMMENT ON COLUMN adt_stay_details.visit_doctor_then IS 'The visit answered to this doctor when the ward named another one beside it; NULL: the doctor of the visit counts';
COMMIT;
