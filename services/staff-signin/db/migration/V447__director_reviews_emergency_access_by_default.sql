-- The hospital director reviews emergency accesses unless the hospital says otherwise (owner's decision, 28 December 2026).
-- Until now m33.emergencyAccess.directorReviews (V442) started off, and the only other reviewers are named by two database operators: a new
-- hospital had nobody who could review, although every emergency access must be reviewed afterwards. The setting now starts on.
-- A hospital that never chose is switched on here; a hospital whose two administrators decided about it (a proposal names "drv") keeps its choice.
-- Still a setting, changed by two people on the settings page. Never a setting: nobody reviews their own access (review_break_glass, SELF_REVIEW_FORBIDDEN).
-- AdministrationSettingsSync copies the value to the identity database, where it acts. The earlier service keeps working: it reads the same column.
--
-- Who reviews is a choice among the hospital's leaders (setting m33.emergencyAccess.reviewJobs):
--  emergency_review_jobs  the jobs whose holders review an emergency access, JOB_ codes joined with commas, never empty. NULL means that nobody has
--                         chosen here: the value in force is then read once from the identity database (the privacy and audit officer, and the director
--                         while the switch above is on), and each approved change is copied back (services/identity/db/emergency_access_reviewers_v1.sql).
--                         The service takes only leadership jobs; the switch above then only says whether the director is in the list.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings
 ADD COLUMN emergency_review_jobs text CHECK(length(emergency_review_jobs)<=400 AND emergency_review_jobs ~ '^JOB_[A-Z0-9_]+(,JOB_[A-Z0-9_]+)*$');
ALTER TABLE medicuria_signin.admin_settings ALTER COLUMN director_reviews_emergency SET DEFAULT true;
-- Row security also binds the owner, who names no hospital here, so it is lifted for this one statement only.
ALTER TABLE medicuria_signin.admin_settings NO FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_proposals NO FORCE ROW LEVEL SECURITY;
UPDATE medicuria_signin.admin_settings s SET director_reviews_emergency=true
 WHERE NOT s.director_reviews_emergency
  AND NOT EXISTS(SELECT 1 FROM medicuria_signin.settings_proposals p WHERE p.cell_id=s.cell_id AND p.changes ? 'drv');
ALTER TABLE medicuria_signin.settings_proposals FORCE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.admin_settings FORCE ROW LEVEL SECURITY;
COMMIT;
