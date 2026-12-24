-- MEDICURIA U442 - takes V442 back. Run by a person, never by a script, after the earlier staff-signin runs again.
-- The earlier service does not need the undo: it does not read the column. Before running it, switch the setting off on the settings page and wait
-- 15 seconds, so the identity database has the value "off"; otherwise the director keeps the review there.
-- The list signin_migrations still names V442 afterwards: remove that line by hand, or staff-signin-init.sh will not apply it again.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings DROP COLUMN director_reviews_emergency;
COMMIT;
