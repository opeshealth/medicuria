-- MEDICURIA V750 - M03 reception "Gone in" mark.
-- Reception (triage:queue) may record that a called patient has gone into the consultation room. The ticket stays CALLED: only the
-- receiving clinician's START opens the consultation. The mark is a stamp (who, when) on the live ticket, set once per call; a new call clears it.
-- consultation_queue_commands also accepts SENT_IN, PAUSE and RESUME so their idempotency receipts can be stored.
ALTER TABLE consultation_queue_entries
 ADD COLUMN sent_in_at timestamptz,
 ADD COLUMN sent_in_by uuid,
 ADD CONSTRAINT consultation_queue_entries_sent_in_stamp CHECK ((sent_in_at IS NULL) = (sent_in_by IS NULL));
COMMENT ON COLUMN consultation_queue_entries.sent_in_at IS 'V750: when reception marked the called patient as gone in (NULL until marked; cleared by a new call).';

ALTER TABLE consultation_queue_commands DROP CONSTRAINT IF EXISTS consultation_queue_commands_action_check;
ALTER TABLE consultation_queue_commands ADD CONSTRAINT consultation_queue_commands_action_check
 CHECK (action IN ('CALL','NO_ANSWER','START','COMPLETE','REMOVE','PAUSE','RESUME','SENT_IN'));
