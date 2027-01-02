-- MEDICURIA V1701 (M04, additive): a bedside check of a ward round may be empty: nobody was asked. false stays "asked or looked at, and not done".
-- Until now a note of the round, and a round made by measuring vital signs, were kept with six checks "not done". Stored rounds are not touched: nobody
-- can tell afterwards which of them were asked. A round with a check that is not done or not asked still needs a note of 5 characters.
-- The constraint of V481 stays; it lets an empty value pass, so the one added here closes that. Undo: U1701.
BEGIN;
SET LOCAL lock_timeout='10s';
ALTER TABLE ward_rounds
 ALTER COLUMN check_pain DROP NOT NULL,
 ALTER COLUMN check_position DROP NOT NULL,
 ALTER COLUMN check_toileting DROP NOT NULL,
 ALTER COLUMN check_possessions DROP NOT NULL,
 ALTER COLUMN check_iv_site DROP NOT NULL,
 ALTER COLUMN check_skin_falls DROP NOT NULL,
 ADD CONSTRAINT ward_rounds_not_asked_needs_note CHECK (length(btrim(note)) >= 5 OR (check_pain IS TRUE AND check_position IS TRUE AND check_toileting IS TRUE
  AND check_possessions IS TRUE AND check_iv_site IS TRUE AND check_skin_falls IS TRUE));
COMMENT ON COLUMN ward_rounds.check_pain IS 'true: done; false: not done; NULL: not asked. The same for the five other checks.';
COMMIT;
