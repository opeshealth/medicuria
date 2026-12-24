-- MEDICURIA U441 - takes V441 back. Run by a person, never by a script, and only after the earlier staff-signin runs again.
-- The earlier service does not need the undo: it never writes the new kind. Audit rows are never deleted: with one locked screen recorded this file stops
-- and changes nothing.
-- The list signin_migrations still names V441 afterwards: remove that line by hand, or staff-signin-init.sh will not apply it again.
BEGIN;
LOCK TABLE medicuria_signin.audit IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_signin.audit WHERE kind='SCREEN_LOCKED') THEN RAISE EXCEPTION 'locked screens are recorded: keep V441'; END IF;
END $u$;
DROP INDEX medicuria_signin.signin_audit_screen_locked_idx;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED',
 'ONE_TIME_PASSWORD_ISSUED','ONE_TIME_PASSWORD_EXPIRED','SIGNED_OUT'));
COMMIT;
