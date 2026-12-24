-- Hospital setting m33.emergencyAccess.directorReviews: may the hospital director review an emergency access after it ended?
-- Off by default: until now the director only reads the list and the privacy officer reviews. Never a setting: nobody reviews their own access.
-- AdministrationSettingsSync copies the value to the identity database (access_decisions_v1.sql), which checks it at every review.
BEGIN;
ALTER TABLE medicuria_signin.admin_settings ADD COLUMN director_reviews_emergency boolean NOT NULL DEFAULT false;
COMMIT;
