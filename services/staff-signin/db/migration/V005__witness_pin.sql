-- Bedside witness for controlled medicines (nurse drawing, Medication round, 13 December 2026): a second staff member types their own
-- staff ID and PIN on the nurse's screen. The PIN is checked here, by the same verifier and the same lockout as sign-in: a wrong PIN counts
-- in the account's failure counter, so this check can never be used to guess PINs past the hospital's limit. Attempts are audited without
-- the PIN. No setting is added: the sign-in lockout settings apply unchanged.
BEGIN;
ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','WITNESS_PIN_VERIFIED','WITNESS_PIN_DENIED'));
COMMIT;
