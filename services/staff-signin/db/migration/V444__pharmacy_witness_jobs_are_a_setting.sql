-- Jobs that may be the second person when the pharmacy hands over a controlled medicine, on the settings page (m13.handover.witnessJobs, 27 December 2026).
-- The witness itself is never a setting. NULL: nobody has chosen here, and the list of the installation applies (MEDICURIA_SIGNIN_PHARMACY_WITNESS_JOBS).
-- Never empty: a controlled medicine always has a second person. The service takes only jobs of registered staff, and those the installation names.
-- Additive: the earlier service does not read this column.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings
 ADD COLUMN pharmacy_witness_jobs text CHECK(length(pharmacy_witness_jobs)<=600 AND pharmacy_witness_jobs ~ '^job[a-z]+(,job[a-z]+)*$');
COMMIT;
