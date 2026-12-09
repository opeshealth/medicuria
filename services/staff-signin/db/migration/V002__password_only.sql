-- Accounts that must sign in with their password, never a PIN (spec D6: administrator and platform powers).
-- Set by an access administrator; every change is audited with a reason.
BEGIN;
ALTER TABLE medicuria_signin.credentials ADD COLUMN password_only boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED'));
COMMIT;
