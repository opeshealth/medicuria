-- MEDICURIA V508 - M03 doctor's queue (drawing of 13 December 2026): each ticket keeps the reason for the visit and the time triage signed the
-- assessment, copied from the triage case when triage sends the patient, so the doctor's list never reads every triage case on each refresh.
-- reason_for_visit is the case's arrival reason as one line (control characters and runs of spaces made one space, at most 200 characters).
-- Unlike a door label, "<" and ">" stay allowed: they are clinical words here ("temperature > 39"); the screen shows the text as text.
-- A ticket queued without triage (registration, a QR check-in) keeps both empty: nothing is invented. Existing tickets stay empty.
-- Additive and authority-free; the runtime role inserts both with the ticket (R421 table grant) and may fill them on an existing ticket (R508).
-- Rollback: ALTER TABLE consultation_queue_entries DROP COLUMN reason_for_visit, DROP COLUMN triaged_at;
ALTER TABLE consultation_queue_entries
 ADD COLUMN reason_for_visit text
  CHECK (reason_for_visit IS NULL OR (length(btrim(reason_for_visit)) BETWEEN 1 AND 200 AND reason_for_visit = btrim(reason_for_visit) AND reason_for_visit !~ '[[:cntrl:]]')),
 ADD COLUMN triaged_at timestamptz;
