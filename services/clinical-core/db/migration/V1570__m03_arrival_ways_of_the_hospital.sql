-- MEDICURIA V1570 (M03) - a way of arriving that the hospital adds in the control panel (emergency.arrival_modes) can be kept with the arrival.
-- Until now both tables accepted capital codes only, while the setting (V711) accepts words. The service checks the way against the hospital's list; the table checks how it is
-- written, as V711 does. Every stored way already fits. No stored row changes. Grants: none needed. Undo: U1570.
BEGIN;
-- The old checks have no name of their own: they are found by what they say.
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'm03_emergency_intakes'::regclass AND contype = 'c'
  AND position('arrival_mode ~' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE m03_emergency_intakes DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE m03_emergency_intakes ADD CONSTRAINT m03_emergency_intakes_arrival_mode_words CHECK (arrival_mode ~ '^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$');
DO $names$
DECLARE n text;
BEGIN
 SELECT conname INTO STRICT n FROM pg_constraint WHERE conrelid = 'm03_emergency_known_arrivals'::regclass AND contype = 'c'
  AND position('arrival_mode ~' IN pg_get_constraintdef(oid)) > 0;
 EXECUTE format('ALTER TABLE m03_emergency_known_arrivals DROP CONSTRAINT %I', n);
END $names$;
ALTER TABLE m03_emergency_known_arrivals ADD CONSTRAINT m03_emergency_known_arrivals_arrival_mode_words CHECK (arrival_mode ~ '^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$');
COMMIT;
