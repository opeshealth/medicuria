-- The hospital switches a whole module off and on again from the control panel. The sign-in issuer asks for the list and leaves the rights of a
-- switched-off module out of every person's service tokens; background services keep theirs, so hand-offs still arrive.
--   module_switches         the state now, one row per module that was ever switched. No row: the module is on.
--   module_switch_changes   every change with who, when and why. Only ever added to. seq counts the changes of the hospital; the highest one is the
--                           version of the whole list, so whoever keeps a copy can tell that it is old.
-- The modules that hold sign-in, settings, patients' identity, privacy, audit and backups can never be off: the table refuses it, whatever the service says.
-- Same cell row security as V003/V430/V434. Grants for the runtime role: deploy/synthetic/init/staff-signin-init.sh.
BEGIN;
-- Never hold up people who are signing in: give up after 10 seconds and let the release stop, nothing is changed then.
SET LOCAL lock_timeout='10s';
CREATE TABLE medicuria_signin.module_switches(
 cell_id uuid NOT NULL,
 module_id varchar(12) NOT NULL CHECK(module_id ~ '^(M[0-9]{2}|PROGRAMMES)$'),
 enabled boolean NOT NULL,
 version bigint NOT NULL CHECK(version>=1),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 PRIMARY KEY(cell_id,module_id),
 CONSTRAINT module_switches_always_on CHECK(enabled OR module_id NOT IN('M01','M29','M30','M32','M33','M34','M40'))
);
ALTER TABLE medicuria_signin.module_switches ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.module_switches FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.module_switches
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);

CREATE TABLE medicuria_signin.module_switch_changes(
 cell_id uuid NOT NULL,
 seq bigint NOT NULL CHECK(seq>=1),
 command_id uuid NOT NULL,
 actor uuid NOT NULL,
 module_id varchar(12) NOT NULL CHECK(module_id ~ '^(M[0-9]{2}|PROGRAMMES)$'),
 from_enabled boolean NOT NULL,
 to_enabled boolean NOT NULL,
 -- The version of the module after this change, for the answer to a repeated command.
 module_version bigint NOT NULL CHECK(module_version>=1),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 changed_at timestamptz NOT NULL,
 PRIMARY KEY(cell_id,seq),
 UNIQUE(cell_id,actor,command_id),
 UNIQUE(cell_id,module_id,module_version),
 CHECK(from_enabled<>to_enabled),
 CONSTRAINT module_switch_changes_always_on CHECK(to_enabled OR module_id NOT IN('M01','M29','M30','M32','M33','M34','M40'))
);
ALTER TABLE medicuria_signin.module_switch_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.module_switch_changes FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.module_switch_changes
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE TRIGGER module_switch_changes_append_only BEFORE UPDATE OR DELETE ON medicuria_signin.module_switch_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.sign_in_events_append_only();

ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED',
 'ONE_TIME_PASSWORD_ISSUED','ONE_TIME_PASSWORD_EXPIRED','SIGNED_OUT','SCREEN_LOCKED','MODULE_SWITCHED'));
COMMIT;
