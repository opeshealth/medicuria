-- MEDICURIA V1170 - M12 hand-off from arrival to the scan room (drawing 8-imaging.html, Scanning queue: "Arrived, identity checked and safety
-- cleared"; docs/knowledge/accounts/08-imaging.md 08-H9). Additive: one more workflow rule on the append-only imaging_settings versions (V509, V870).
--   scan_after_arrival  true  (as drawn): the scanning queue lists an examination only once the patient was checked in
--                       false: booked and walk-in examinations are listed before the check-in
-- Facility setting m12.workflow.scanAfterArrival (registers/facility-settings.d/imaging-workflow.json). It decides what the queue lists; the safety
-- screening, payment and cancellation checks of the acquisition itself are unchanged.
ALTER TABLE imaging_settings ADD COLUMN scan_after_arrival boolean NOT NULL DEFAULT true;
