-- MEDICURIA V1160 - M03 arrivals: the reason given when the appointment was booked (drawing 4-reception.html, Arrivals "Reason").
-- An arrival made from an M02 appointment (V1157) copies the booking reason to the check-in point's first written question. A point without a
-- written question had nowhere to keep it, so it was lost. It is now kept in its own nullable column.
-- NULL when the answer already holds the reason, when none was given, for the other channels, and for arrivals recorded before this version.
-- Written once, with the arrival: no UPDATE is granted. The table grants of R484 (SELECT, INSERT) and its row-level security policies already cover
-- a new column, so there is no R1160. The registered phone is not stored here: it stays sealed in M01 and is read for the caller.
-- Additive: the previous version keeps running (it never reads or writes the column).
-- Rollback: ALTER TABLE consultation_arrivals DROP COLUMN booking_reason;
BEGIN;

ALTER TABLE consultation_arrivals
 ADD COLUMN booking_reason text,
 ADD CONSTRAINT consultation_arrivals_booking_reason
  CHECK (booking_reason IS NULL OR (channel = 'APPOINTMENT' AND length(btrim(booking_reason)) BETWEEN 1 AND 200));

COMMIT;
