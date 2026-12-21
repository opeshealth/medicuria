-- MEDICURIA V1290 (M14, additive): two hand-off repairs of 13-theatre.html.
--  * A cancelled case gives its reserved sterile set back: the set history accepts the action UNRESERVED, which names the case and the cycle.
--    The recall list reads it, so a patient whose reservation ended unused is not named in place of the one who received the set.
--  * A theatre specimen carries its own number (SP-000001 upwards), given by the service. Specimens recorded before stay without one.
BEGIN;
ALTER TABLE medicuria_operations.m14_cssd_set_events DROP CONSTRAINT m14_cssd_set_events_action_check;
ALTER TABLE medicuria_operations.m14_cssd_set_events ADD CONSTRAINT m14_cssd_set_events_action_check
 CHECK(action IN('CREATED','CLEANED','PACKED','LOADED','STERILE','ISSUED','RETURNED','RESERVED','UNRESERVED','FAILED','QUARANTINED'));
ALTER TABLE medicuria_operations.m14_cssd_set_events ADD CONSTRAINT m14_cssd_unreserved_case CHECK(action<>'UNRESERVED' OR case_id IS NOT NULL);

ALTER TABLE medicuria_operations.m14_intraop_events ADD COLUMN specimen_no varchar(20) CHECK(specimen_no ~ '^SP-[0-9]{6,12}$');
ALTER TABLE medicuria_operations.m14_intraop_events ADD CONSTRAINT m14_intraop_specimen_no CHECK(specimen_no IS NULL OR event_kind='SPECIMEN');
CREATE UNIQUE INDEX m14_intraop_specimen_no_once ON medicuria_operations.m14_intraop_events(cell_id,facility_id,specimen_no) WHERE specimen_no IS NOT NULL;
COMMIT;
