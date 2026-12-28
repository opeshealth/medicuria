-- Takes V446 back: the hospital chooses 1 to 120 minutes again. A value over 120 is first lowered to 120, the earlier ceiling.
BEGIN;
UPDATE medicuria_signin.settings SET idle_lock_minutes=120 WHERE idle_lock_minutes>120;
ALTER TABLE medicuria_signin.settings DROP CONSTRAINT IF EXISTS settings_idle_lock_minutes_check;
ALTER TABLE medicuria_signin.settings ADD CONSTRAINT settings_idle_lock_minutes_check CHECK(idle_lock_minutes BETWEEN 1 AND 120);
COMMIT;
