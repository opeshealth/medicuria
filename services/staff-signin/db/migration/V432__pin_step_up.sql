-- PIN step-up before a sensitive action (M33 emergency access, 19 December 2026). The web server re-checks the signed-in person's own PIN
-- over the back channel; wrong PINs count in the same failure counter as sign-in and the screen lock. Every attempt is audited, never with
-- the PIN. Hospital setting emergency_access_pin_recheck (default on): the emergency access request needs that proof. Changing it is an
-- administrator's audited settings change (SETTINGS_CHANGED), like the other sign-in settings.
BEGIN;
ALTER TABLE medicuria_signin.settings
 ADD COLUMN emergency_access_pin_recheck boolean NOT NULL DEFAULT true;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED'));
COMMIT;
