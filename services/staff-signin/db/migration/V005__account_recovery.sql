-- Account recovery (drawing 22-account-recovery-and-role, screen G-S02). A person who has lost their PIN or password gets a one-time
-- code from a supervisor or the IT desk, then chooses a new PIN or password themselves. Sign-in stays staff ID plus PIN or password:
-- no second factor is added. The code is shown once to the person who issues it, stored only as a hash, works once and expires.
-- Hospital settings (industry-standard defaults): how long a code lives (10 minutes) and who may issue one (supervisor, IT desk).
BEGIN;
ALTER TABLE medicuria_signin.settings
 ADD COLUMN recovery_code_minutes smallint NOT NULL DEFAULT 10 CHECK(recovery_code_minutes BETWEEN 5 AND 60),
 ADD COLUMN recovery_supervisor_issues boolean NOT NULL DEFAULT true,
 ADD COLUMN recovery_it_desk_issues boolean NOT NULL DEFAULT true,
 ADD CONSTRAINT settings_recovery_issuer_check CHECK(recovery_supervisor_issues OR recovery_it_desk_issues);

CREATE TABLE medicuria_signin.recovery_codes(
 code_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cell_id uuid NOT NULL,
 staff_id varchar(16) NOT NULL,
 code_hash char(64) NOT NULL CHECK(code_hash ~ '^[0-9a-f]{64}$'),
 issuer_kind varchar(12) NOT NULL CHECK(issuer_kind IN('SUPERVISOR','IT_DESK')),
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 failures smallint NOT NULL DEFAULT 0 CHECK(failures >= 0),
 closed_at timestamptz,
 closed_how varchar(8) CHECK(closed_how IN('USED','REPLACED','TRIES')),
 FOREIGN KEY(cell_id, staff_id) REFERENCES medicuria_signin.credentials(cell_id, staff_id),
 CHECK(expires_at > issued_at),
 CHECK((closed_at IS NULL) = (closed_how IS NULL))
);
-- One open code per account: issuing another closes the old one.
CREATE UNIQUE INDEX recovery_codes_one_open ON medicuria_signin.recovery_codes(cell_id, staff_id) WHERE closed_at IS NULL;

ALTER TABLE medicuria_signin.recovery_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.recovery_codes FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.recovery_codes
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);

ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED'));
COMMIT;
