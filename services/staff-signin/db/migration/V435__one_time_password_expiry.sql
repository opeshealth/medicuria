-- A one-time password that an administrator hands to a new staff member (owner order 22 December 2026): it ends after a set number of hours,
-- and every issue is recorded once by command id. The password itself is never stored: credentials.password_hash holds its hash as before.
-- Accounts that exist already have no end (NULL) and behave exactly as before.
BEGIN;
ALTER TABLE medicuria_signin.credentials ADD COLUMN one_time_password_expires_at timestamptz;

-- Hospital settings: identity.one_time_password_hours (default 72: a password handed over on a Friday still works on the Monday) and
-- identity.staff_account_id_prefix, used only when an account is added without an ID from HR. Keep it different from HR's own prefix
-- (staff_id_prefix), because the two services count separately.
ALTER TABLE medicuria_signin.settings
 ADD COLUMN one_time_password_hours smallint NOT NULL DEFAULT 72 CHECK(one_time_password_hours BETWEEN 1 AND 336),
 ADD COLUMN staff_account_id_prefix varchar(6) NOT NULL DEFAULT 'ACC' CHECK(staff_account_id_prefix ~ '^[A-Z]{2,6}$');

CREATE TABLE medicuria_signin.one_time_password_issues(
 cell_id uuid NOT NULL,
 command_id uuid NOT NULL,
 staff_id varchar(16) NOT NULL,
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 PRIMARY KEY(cell_id,command_id),
 FOREIGN KEY(cell_id,staff_id) REFERENCES medicuria_signin.credentials(cell_id,staff_id),
 CHECK(expires_at>issued_at)
);
CREATE INDEX one_time_password_issues_staff ON medicuria_signin.one_time_password_issues(cell_id,staff_id,issued_at DESC);
ALTER TABLE medicuria_signin.one_time_password_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.one_time_password_issues FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.one_time_password_issues
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE TRIGGER one_time_password_issues_append_only BEFORE UPDATE OR DELETE ON medicuria_signin.one_time_password_issues
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.sign_in_events_append_only();

-- Nobody hands a one-time password to themselves: refused here too, whatever the service asks.
CREATE FUNCTION medicuria_signin.one_time_password_other_person() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM medicuria_signin.credentials WHERE cell_id=NEW.cell_id AND staff_id=NEW.staff_id AND user_ref<>NEW.issued_by AND must_set_password) THEN
  RAISE EXCEPTION 'ONE_TIME_PASSWORD_REFUSED' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER one_time_password_other_person BEFORE INSERT ON medicuria_signin.one_time_password_issues
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.one_time_password_other_person();
REVOKE ALL ON FUNCTION medicuria_signin.one_time_password_other_person() FROM PUBLIC;

ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED',
 'ONE_TIME_PASSWORD_ISSUED','ONE_TIME_PASSWORD_EXPIRED'));
COMMIT;
