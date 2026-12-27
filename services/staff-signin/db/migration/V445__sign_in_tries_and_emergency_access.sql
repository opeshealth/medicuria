-- Three values that only the server or the installer could change until now, on the settings page (27 December 2026):
--  sign_in_tries_per_minute  sign-in tries a minute from one network address (m33.signin.triesPerMinutePerAddress). Never under 20: the whole
--                            hospital often shares one address, and a lower number would shut everybody out. Never over 300.
--  emergency_access_jobs     jobs that may ask for emergency access (m33.emergencyAccess.requestJobs), JOB_ codes joined with commas, never empty
--  emergency_review_hours    hours to review an emergency access after it ended (m33.emergencyAccess.reviewHours). At least one hour and at most 30 days:
--                            the review itself cannot be switched off.
-- NULL means that nobody has chosen here. The tries then stay as the server was installed. The other two are read once from the identity database, where
-- they act, and AdministrationSettingsSync copies the choice back (services/identity/db/emergency_access_settings_v1.sql).
-- Additive: the earlier service does not read these columns.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings
 ADD COLUMN sign_in_tries_per_minute integer CHECK(sign_in_tries_per_minute BETWEEN 20 AND 300),
 ADD COLUMN emergency_access_jobs text CHECK(length(emergency_access_jobs)<=1200 AND emergency_access_jobs ~ '^JOB_[A-Z0-9_]+(,JOB_[A-Z0-9_]+)*$'),
 ADD COLUMN emergency_review_hours integer CHECK(emergency_review_hours BETWEEN 1 AND 720);
COMMIT;
