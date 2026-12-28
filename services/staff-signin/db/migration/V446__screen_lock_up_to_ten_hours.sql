-- The screen may stay unlocked for up to 10 hours without use (owner's decision, 28 December 2026). Until now the hospital could choose 1 to 120
-- minutes (V004); it may now choose 1 to 600 (setting m33.screenLock.idleMinutes). The default stays 5 minutes and no hospital's value changes here.
-- The session still ends after the hospital's session length (V438), whatever the lock time.
-- The earlier service keeps working: it only ever writes 1 to 120. Undo: put the earlier check back after lowering any value over 120.
BEGIN;
ALTER TABLE medicuria_signin.settings DROP CONSTRAINT IF EXISTS settings_idle_lock_minutes_check;
ALTER TABLE medicuria_signin.settings ADD CONSTRAINT settings_idle_lock_minutes_check CHECK(idle_lock_minutes BETWEEN 1 AND 600);
COMMIT;
