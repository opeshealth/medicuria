-- A person who keeps working stays signed in for a shift. The session itself stays short: the sign-in issuer renews it and asks this service
-- each time whether the account may go on (POST /internal/session-check).
--   session_max_hours  hospital setting m33.session.maxHours: hours after a sign-in when the person must sign in again, whatever they do (12).
--   SIGNED_OUT         audit kind: one session was ended by its own person. The reason holds the session's random id, never a token, and that
--                      session is not renewed again. The audit is append-only, so a sign-out cannot be taken back.
-- No new table: the grants on settings and audit cover both.
BEGIN;
ALTER TABLE medicuria_signin.settings
 ADD COLUMN session_max_hours smallint NOT NULL DEFAULT 12 CHECK(session_max_hours BETWEEN 1 AND 24);
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED',
 'ONE_TIME_PASSWORD_ISSUED','ONE_TIME_PASSWORD_EXPIRED','SIGNED_OUT'));
CREATE INDEX signin_audit_signed_out_idx ON medicuria_signin.audit(cell_id,reason) WHERE kind='SIGNED_OUT';
COMMIT;
