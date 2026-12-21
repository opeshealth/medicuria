-- MEDICURIA V1207 - M10: whether doctors may report patient-safety incidents and read their own reports, as a hospital setting
-- (m10.doctor.mayReportIncidents). Owner decision of 21 December 2026: critical decisions are no longer hardcoded. The right itself
-- (incident:report, incident:read) is granted to the doctor's job; this column lets an administrator switch it off per hospital.
-- Default true, as drawn (2-doctor.html shows the doctor reporting an incident and reading "My reports").
-- Added to the incident settings (V514), which already carry append-only versions with author, time, reason, audit row and outbox
-- event. Additive only: existing rows take the default. Row-level security, grants and the runtime policies of R514 cover the whole
-- table (SELECT and INSERT), so no new runtime-scope file is needed.
BEGIN;

ALTER TABLE incident_settings
 ADD COLUMN doctor_may_report_incidents boolean NOT NULL DEFAULT true;

COMMIT;
