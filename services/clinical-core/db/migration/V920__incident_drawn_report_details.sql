-- V920: the rest of the drawn incident report (3-nurse.html "<INC>") becomes stored fields on the append-only
-- incident_reports row: who was affected, the order of events, injury and vital signs after the event, who examined
-- it, who was told, the contributing factors and how it could be prevented. All nullable: historic reports and
-- reports filed without them read as not recorded. Rows stay insert-only (the existing grants give no UPDATE).
BEGIN;

ALTER TABLE incident_reports
 ADD COLUMN affected_person varchar(200),
 ADD COLUMN sequence_of_events varchar(2000),
 ADD COLUMN injury_after varchar(1000),
 ADD COLUMN vitals_after varchar(500),
 ADD COLUMN examined_by varchar(200),
 ADD COLUMN who_was_told varchar(300),
 ADD COLUMN contributing_factors varchar(1000),
 ADD COLUMN prevention varchar(1000);

COMMIT;
