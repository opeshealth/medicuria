-- MEDICURIA U447 - takes V447 back. Run by a person, never by a script, after the earlier staff-signin runs again.
-- Only the starting value goes back to "off". No hospital's value is changed here: a hospital that V447 switched on keeps the director's review
-- until two administrators switch it off on the settings page, so no emergency access is left without a reviewer by this undo.
-- The chosen review jobs are dropped here; the identity database keeps the last list it was given (its own undo is U_emergency_access_reviewers_v1.sql).
-- The list signin_migrations still names V447 afterwards: remove that line by hand, or staff-signin-init.sh will not apply it again.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings ALTER COLUMN director_reviews_emergency SET DEFAULT false;
ALTER TABLE medicuria_signin.admin_settings DROP COLUMN emergency_review_jobs;
COMMIT;
