-- MEDICURIA V1238 - M03: a consultation ticket never keeps a patient out of care (review of 22 December 2026).
-- 1. consultation_home_settings.open_ticket_hours: after how many hours an unfinished consultation no longer holds the patient, 24 by default, 1 to 168.
--    When the patient is sent to a doctor again after that time, the old ticket is closed ("not finished") in the same transaction and the new one opens.
--    Existing versions of the settings take the default. An operational default, not a clinical limit: one full day covers every shift.
-- 2. consultation_queue_entries: return_of / return_to name the consultation a patient comes back from (with results, or sent on by the doctor to
--    another point) and the doctor expected; returned_at marks a paused patient who is back.
-- 3. The receipt of a queue action also accepts TAKE_OVER, RETURN and SEND_TO.
-- Additive. Runtime rights for returned_at: R1238. Rollback: ConsultationJdbc of the release before, then drop the four columns and restore the V750 check.
BEGIN;
ALTER TABLE consultation_home_settings ADD COLUMN open_ticket_hours integer NOT NULL DEFAULT 24 CHECK (open_ticket_hours BETWEEN 1 AND 168);
ALTER TABLE consultation_queue_entries ADD COLUMN return_of uuid, ADD COLUMN return_to uuid, ADD COLUMN returned_at timestamptz;
ALTER TABLE consultation_queue_entries ADD CONSTRAINT consultation_queue_return_of_fk FOREIGN KEY (tenant_id, facility_id, return_of) REFERENCES consultation_queue_entries(tenant_id, facility_id, entry_id);
CREATE INDEX consultation_queue_return_of ON consultation_queue_entries (tenant_id, facility_id, return_of) WHERE return_of IS NOT NULL;
ALTER TABLE consultation_queue_commands DROP CONSTRAINT IF EXISTS consultation_queue_commands_action_check;
ALTER TABLE consultation_queue_commands ADD CONSTRAINT consultation_queue_commands_action_check
 CHECK (action IN ('CALL','NO_ANSWER','START','COMPLETE','REMOVE','PAUSE','RESUME','SENT_IN','TAKE_OVER','RETURN','SEND_TO'));
COMMIT;
