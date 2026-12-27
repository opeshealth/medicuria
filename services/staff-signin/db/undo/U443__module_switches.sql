-- MEDICURIA U443 - takes V443 back. Run by a person, never by a script, and only after the earlier staff-signin and sign-in issuer run again.
-- The earlier service does not need the undo: it does not read the tables. Without them every module is on.
-- Changes and audit rows are never deleted: with one switch recorded this file stops and changes nothing.
-- The list signin_migrations still names V443 afterwards: remove that line by hand, or staff-signin-init.sh will not apply it again.
BEGIN;
LOCK TABLE medicuria_signin.audit, medicuria_signin.module_switches, medicuria_signin.module_switch_changes IN ACCESS EXCLUSIVE MODE;
-- Row-level security would hide the rows from the count: with it off, a login that may not see everything gets an error instead of a wrong "empty".
SET LOCAL row_security=off;
DO $u$ BEGIN
 IF EXISTS(SELECT 1 FROM medicuria_signin.module_switch_changes) OR EXISTS(SELECT 1 FROM medicuria_signin.audit WHERE kind='MODULE_SWITCHED')
  THEN RAISE EXCEPTION 'module switches are recorded: keep V443'; END IF;
END $u$;
DROP TABLE medicuria_signin.module_switch_changes;
DROP TABLE medicuria_signin.module_switches;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED',
 'ONE_TIME_PASSWORD_ISSUED','ONE_TIME_PASSWORD_EXPIRED','SIGNED_OUT','SCREEN_LOCKED'));
COMMIT;
