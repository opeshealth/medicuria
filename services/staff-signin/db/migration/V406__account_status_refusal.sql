-- Drawing 15 staff account lifecycle: a SUSPENDED or CLOSED workforce account (identity database) cannot sign in or unlock a screen, and
-- suspending or closing it ends the person's existing sessions (sessions_valid_after, V405). Two audit kinds record both, without secrets.
-- Additive: keeps every earlier audit kind.
BEGIN;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED'));
COMMIT;
