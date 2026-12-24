-- Drawing 15 "Settings" page (Administration and IT): a setter changes values, gives a reason and sends the change for approval; a second
-- person approves or refuses it; the page lists the changes. Owner decision 2026-12-21 (exact-admin items 1 and 3).
--
-- Three sign-in values already live in medicuria_signin.settings (V001/V004): screen lock minutes (idle_lock_minutes), wrong PINs before the
-- account waits (lock_after) and PIN length (pin_length). The other drawn values get one row per hospital cell here, with the drawing's values
-- as install defaults: emergency access 60 minutes, access review every 6 months, nightly backup at 02:00 kept 30 days, at most 24 hours of
-- offline work, French by default, time zone Africa/Douala (AGENTS.md section 4).
--
-- A change is a proposal (append-only) and at most one decision (append-only). The proposal stamps the hospital's second-person setting in
-- force when it was made; the database refuses a decision by the proposer unless that stamp allowed a single person, so nobody can bypass it.
-- Approving applies the values in the same transaction as the decision and its audit row (CredentialStore/AdminSettingsStore).
-- Same cell row security as V003/V430/V431. Rows of proposals and decisions are never changed or deleted.
BEGIN;
CREATE TABLE medicuria_signin.admin_settings(
 cell_id uuid PRIMARY KEY,
 emergency_access_minutes smallint NOT NULL DEFAULT 60 CHECK(emergency_access_minutes BETWEEN 5 AND 1440),
 access_review_months smallint NOT NULL DEFAULT 6 CHECK(access_review_months BETWEEN 1 AND 24),
 backup_time time NOT NULL DEFAULT '02:00',
 backup_keep_days smallint NOT NULL DEFAULT 30 CHECK(backup_keep_days BETWEEN 1 AND 3650),
 offline_hours smallint NOT NULL DEFAULT 24 CHECK(offline_hours BETWEEN 1 AND 720),
 default_language varchar(2) NOT NULL DEFAULT 'fr' CHECK(default_language IN('fr','en')),
 time_zone varchar(64) NOT NULL DEFAULT 'Africa/Douala' CHECK(time_zone ~ '^[A-Za-z_]+(/[A-Za-z_+-]+){1,2}$'),
 -- Hospital setting identity.settings_second_person_required (default on, as drawn: "a change needs a second person").
 second_person_required boolean NOT NULL DEFAULT true,
 version bigint NOT NULL DEFAULT 1,
 updated_by uuid,
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE medicuria_signin.admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.admin_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.admin_settings
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);

CREATE TABLE medicuria_signin.settings_proposals(
 proposal_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 command_id uuid NOT NULL,
 proposed_by uuid NOT NULL,
 -- Only the changed values, by drawing key (lock, try, len, ema, rev, bk, keep, off, lang, tz), with the value before each change.
 changes jsonb NOT NULL CHECK(jsonb_typeof(changes)='object' AND changes <> '{}'::jsonb),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 single_person_allowed boolean NOT NULL,
 proposed_at timestamptz NOT NULL,
 UNIQUE(cell_id,proposed_by,command_id)
);
CREATE INDEX settings_proposals_recent ON medicuria_signin.settings_proposals(cell_id,proposed_at DESC);
ALTER TABLE medicuria_signin.settings_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_proposals FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.settings_proposals
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE TRIGGER settings_proposals_append_only BEFORE UPDATE OR DELETE ON medicuria_signin.settings_proposals
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.sign_in_events_append_only();

CREATE TABLE medicuria_signin.settings_decisions(
 proposal_id uuid PRIMARY KEY REFERENCES medicuria_signin.settings_proposals(proposal_id),
 cell_id uuid NOT NULL,
 command_id uuid NOT NULL,
 decided_by uuid NOT NULL,
 approved boolean NOT NULL,
 note varchar(300),
 decided_at timestamptz NOT NULL,
 UNIQUE(cell_id,decided_by,command_id)
);
ALTER TABLE medicuria_signin.settings_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.settings_decisions FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.settings_decisions
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE TRIGGER settings_decisions_append_only BEFORE UPDATE OR DELETE ON medicuria_signin.settings_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.sign_in_events_append_only();

-- The second-person rule in the database: an approval by the proposer is refused unless the proposal's stamp allowed one person.
-- Refusing your own proposal (withdrawing it) is always allowed: it changes nothing.
CREATE FUNCTION medicuria_signin.settings_decision_second_person() RETURNS trigger LANGUAGE plpgsql AS $t$
DECLARE p medicuria_signin.settings_proposals;
BEGIN
 SELECT * INTO p FROM medicuria_signin.settings_proposals WHERE proposal_id=NEW.proposal_id;
 IF NOT FOUND OR p.cell_id<>NEW.cell_id THEN RAISE EXCEPTION 'SETTINGS_PROPOSAL_NOT_FOUND' USING ERRCODE='23503'; END IF;
 IF NEW.approved AND NEW.decided_by=p.proposed_by AND NOT p.single_person_allowed THEN
  RAISE EXCEPTION 'MAKER_CHECKER_VIOLATION' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER settings_decisions_second_person BEFORE INSERT ON medicuria_signin.settings_decisions
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.settings_decision_second_person();
REVOKE ALL ON FUNCTION medicuria_signin.settings_decision_second_person() FROM PUBLIC;

ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED',
 'PIN_STEP_UP_GRANTED','PIN_STEP_UP_DENIED','SETTINGS_PROPOSED','SETTINGS_REFUSED'));
COMMIT;
