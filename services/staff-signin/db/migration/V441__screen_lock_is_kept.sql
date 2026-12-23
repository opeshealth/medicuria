-- A locked screen stays locked when the web server restarts or when another copy of it answers. Until now the lock was only in the memory of one
-- web server. The web server reports it (POST /internal/session-lock) and reads it back with the state of the session (/internal/session-state).
--   SCREEN_LOCKED  audit kind: one session was locked. The reason holds the session's random id, never a token. The session is locked until a later
--                  SCREEN_UNLOCKED of the same person that names this session, or names none (written by the version before this one).
-- No new table: the grants on audit cover it. The version before this one never writes the new kind and keeps working.
BEGIN;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED',
 'ONE_TIME_PASSWORD_ISSUED','ONE_TIME_PASSWORD_EXPIRED','SIGNED_OUT','SCREEN_LOCKED'));
CREATE INDEX signin_audit_screen_locked_idx ON medicuria_signin.audit(cell_id,reason,occurred_at) WHERE kind='SCREEN_LOCKED';
COMMIT;
