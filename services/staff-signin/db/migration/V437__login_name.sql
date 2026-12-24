-- A person may sign in with a login name (an email address) instead of the staff ID (owner decision, 22 December 2026). The staff ID stays the
-- account's identity: the login name only finds it, and every check, lock and audit line is the account's own. Kept in lower case, once per hospital.
-- Names of people are never written in the code: a login name is given on the installation itself.
BEGIN;
ALTER TABLE medicuria_signin.credentials ADD COLUMN login_name varchar(120)
 CHECK(login_name IS NULL OR (login_name=lower(login_name) AND login_name ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'));
CREATE UNIQUE INDEX credentials_login_name_once ON medicuria_signin.credentials(cell_id,login_name) WHERE login_name IS NOT NULL;
COMMIT;
