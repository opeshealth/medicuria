-- Undo of V575 and R011. Swap pharmacy-core and m13-feed-relay back first: the new relay logs PRESCRIBER_NOTICES_STATE_UNAVAILABLE without the table.
-- Only the note of who was told is lost; the "Not supplied" records stay.
BEGIN;
DROP TABLE IF EXISTS medicuria_pharmacy.not_supplied_notices;
COMMIT;
