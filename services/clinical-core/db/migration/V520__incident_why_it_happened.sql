-- V520: the drawn incident detail's "Why it happened" (3-nurse.html incidentPage) becomes a stored field on
-- the append-only report: the reporter's account of why it happened, beside what happened and what was done
-- straight away. Nullable: historic reports and reports filed without it read as not recorded.
BEGIN;

ALTER TABLE incident_reports ADD COLUMN why_it_happened varchar(1000);

COMMIT;
