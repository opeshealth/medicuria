-- Staff sign-in credentials (spec docs/specs/SPEC-staff-id-and-pin.md, D2–D8).
-- Holds staff IDs, argon2id hashes of passwords and PINs, lockout state and a permanent audit.
-- No column may hold a secret in clear: hash columns only accept argon2id PHC strings.
-- Hospital-specific values (prefix, PIN length, lockout) live in settings, set from the admin panel.
BEGIN;
CREATE SCHEMA IF NOT EXISTS medicuria_signin;

CREATE TABLE medicuria_signin.settings(
 cell_id uuid PRIMARY KEY,
 staff_id_prefix varchar(6) NOT NULL CHECK(staff_id_prefix ~ '^[A-Z]{2,6}$'),
 pin_length smallint NOT NULL DEFAULT 6 CHECK(pin_length BETWEEN 6 AND 8),
 lock_after smallint NOT NULL DEFAULT 5 CHECK(lock_after BETWEEN 1 AND 20),
 lock_minutes smallint NOT NULL DEFAULT 15 CHECK(lock_minutes BETWEEN 1 AND 1440),
 admin_lock_after smallint NOT NULL DEFAULT 10 CHECK(admin_lock_after BETWEEN 2 AND 50),
 pin_signin_enabled boolean NOT NULL DEFAULT true,
 version bigint NOT NULL DEFAULT 1,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(admin_lock_after > lock_after)
);

CREATE TABLE medicuria_signin.settings_history(
 change_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 version bigint NOT NULL,
 value jsonb NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 actor_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id, version)
);

-- One counter per hospital; UPDATE ... RETURNING takes a row lock, so two creations never get the same number.
CREATE TABLE medicuria_signin.staff_id_counters(
 cell_id uuid PRIMARY KEY,
 last_value integer NOT NULL DEFAULT 0 CHECK(last_value BETWEEN 0 AND 999999)
);

CREATE TABLE medicuria_signin.credentials(
 cell_id uuid NOT NULL,
 staff_id varchar(16) NOT NULL CHECK(staff_id ~ '^[A-Z]{2,6}-[0-9]{6}-[0-9]$'),
 user_ref uuid NOT NULL,
 password_hash text NOT NULL CHECK(password_hash ~ '^\$argon2id\$v=19\$m=[0-9]+,t=[0-9]+,p=[0-9]+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$'),
 must_set_password boolean NOT NULL,
 pin_hash text CHECK(pin_hash IS NULL OR pin_hash ~ '^\$argon2id\$v=19\$m=[0-9]+,t=[0-9]+,p=[0-9]+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$'),
 must_set_pin boolean NOT NULL,
 failures integer NOT NULL DEFAULT 0 CHECK(failures >= 0),
 locked_until timestamptz,
 admin_locked boolean NOT NULL DEFAULT false,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id, staff_id),
 UNIQUE(cell_id, user_ref),
 CHECK(pin_hash IS NOT NULL OR must_set_pin)
);

-- Who did what, never with what secret. Reasons are only for administrator actions.
CREATE TABLE medicuria_signin.audit(
 event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 cell_id uuid NOT NULL,
 staff_id varchar(16),
 kind varchar(32) NOT NULL CHECK(kind IN(
  'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
  'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED')),
 method varchar(8) CHECK(method IN('PASSWORD','PIN')),
 actor_id uuid,
 reason varchar(300),
 occurred_at timestamptz NOT NULL
);
CREATE INDEX signin_audit_staff_idx ON medicuria_signin.audit(cell_id, staff_id, occurred_at);

CREATE FUNCTION medicuria_signin.audit_is_permanent() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 RAISE EXCEPTION 'sign-in audit and settings history are permanent' USING ERRCODE='integrity_constraint_violation';
END
$t$;
CREATE TRIGGER signin_audit_permanent BEFORE UPDATE OR DELETE ON medicuria_signin.audit
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.audit_is_permanent();
CREATE TRIGGER signin_audit_no_truncate BEFORE TRUNCATE ON medicuria_signin.audit
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_signin.audit_is_permanent();
CREATE TRIGGER signin_settings_history_permanent BEFORE UPDATE OR DELETE ON medicuria_signin.settings_history
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.audit_is_permanent();
COMMIT;
