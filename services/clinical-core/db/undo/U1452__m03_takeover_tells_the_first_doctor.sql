-- MEDICURIA U1452 - takes R1452 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again: the newer one could not
-- save a takeover without it. Messages already sent stay; the earlier service does not send those still waiting, so let them go out first.
-- The migrator's list (medicuria_migrator.applied) still names R1452 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_outbox WHERE event_type = 'consultation.taken_over' AND delivered_at IS NULL) THEN
  RAISE EXCEPTION 'messages of takeovers are still waiting: let them go out first';
 END IF;
END $u$;
DROP POLICY m03_consultation_takeover_outbox_insert ON clinical_outbox;
COMMIT;
