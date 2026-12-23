-- MEDICURIA U1454 - takes R1454 back. Run by a person, never by the migrator, and only after the earlier clinical-core runs again: the newer one could not
-- save these messages without it. The earlier service does not send those still waiting, so let them go out first.
-- The migrator's list (medicuria_migrator.applied) still names R1454 afterwards: remove that line by hand, or it will not apply it again.
BEGIN;
SET LOCAL row_security = off;
DO $u$ BEGIN
 IF EXISTS (SELECT 1 FROM clinical_outbox WHERE delivered_at IS NULL
   AND event_type IN ('medication.order.allergy_stopped','medication.order.pharmacy_refused','nursing_theatre.case_changed')) THEN
  RAISE EXCEPTION 'messages to prescribers or wards are still waiting: let them go out first';
 END IF;
END $u$;
DROP POLICY m08_prescriber_notice_outbox_insert ON clinical_outbox;
DROP POLICY m10_theatre_change_outbox_insert ON clinical_outbox;
COMMIT;
