-- Screen lock of a signed-in person (doctor and nurse drawings, 13 December): the screen is covered, the sign-in is kept, and the
-- person's own PIN unlocks it. Two hospital settings with industry-standard defaults: wrong PINs at the lock screen before the person
-- must sign in again (3), and idle minutes before the screen locks itself (5). Unlock attempts are audited, never with the PIN.
BEGIN;
ALTER TABLE medicuria_signin.settings
 ADD COLUMN screen_unlock_tries smallint NOT NULL DEFAULT 3 CHECK(screen_unlock_tries BETWEEN 1 AND 10),
 ADD COLUMN idle_lock_minutes smallint NOT NULL DEFAULT 5 CHECK(idle_lock_minutes BETWEEN 1 AND 120);
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED'));
COMMIT;
