-- MEDICURIA V1535 (M12, additive): images that nobody reported are told to the doctor who asked.
--  * imaging_settings.unreported_alert_minutes: how long a recorded scan may stand without a report before that doctor is told once "images ready, not
--    reported" (default 60; 0 switches the message off). Before this a hospital without a radiologist left the scan "To report" and told nobody.
--  * one more event name, UNREPORTED_TOLD, in the imaging ledger. The ledger's unique command index keeps it to one per scan.
-- No new grant: the column belongs to a table whose scoped SELECT and INSERT the runtime role already holds. Undo: db/undo/U1535.
BEGIN;
ALTER TABLE imaging_settings ADD COLUMN unreported_alert_minutes integer NOT NULL DEFAULT 60 CHECK (unreported_alert_minutes BETWEEN 0 AND 1440);
-- The list of V1187 plus this one.
ALTER TABLE imaging_events DROP CONSTRAINT imaging_events_event_type_check;
ALTER TABLE imaging_events ADD CONSTRAINT imaging_events_event_type_check
 CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED','REPORT_ACKNOWLEDGED',
   'VIEWER_OPENED','WORKLIST_PUBLISHED','WORKLIST_WITHDRAWN',
   'VET_ACCEPTED','ORDER_RETURNED','ORDER_RESENT','ARRIVED','NO_SHOW','RESULTS_RELEASED','REPEAT_LOGGED',
   'CRITICAL_FINDING_ESCALATED','CRITICAL_ACKNOWLEDGED','CRITICAL_ATTEMPT_LOGGED','MEASUREMENTS_RECORDED',
   'ARRIVAL_SCREENED','ARRIVAL_SCREENING_REVIEWED','UNREPORTED_TOLD'));
COMMIT;
