-- Drawing 15 "Device lost: block it" and "Unblock" (Sessions and devices signed in). Each browser or phone gets a random device id in a
-- long-lived cookie on the sign-in page; only its SHA-256 is stored. Every sign-in attempt records it (sign_in_events.device_hash). A block is
-- an append-only event (BLOCK, then UNBLOCK); the latest event of a device decides. A sign-in from a blocked device is refused like any other
-- refusal and audited DEVICE_BLOCKED_REFUSED. Blocking and unblocking are audited in the same transaction (DEVICE_BLOCKED, DEVICE_UNBLOCKED).
-- Nobody blocks or unblocks their own device (checked by the table). Blocking also ends the owner's open sessions (V405 stamp).
-- Same cell row security as V003/V430.
BEGIN;
ALTER TABLE medicuria_signin.sign_in_events ADD COLUMN device_hash char(64) CHECK(device_hash IS NULL OR device_hash ~ '^[a-f0-9]{64}$');
CREATE INDEX sign_in_events_device ON medicuria_signin.sign_in_events(cell_id,device_hash,occurred_at DESC) WHERE device_hash IS NOT NULL;

CREATE TABLE medicuria_signin.device_block_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 device_hash char(64) NOT NULL CHECK(device_hash ~ '^[a-f0-9]{64}$'),
 -- Whose device it was when blocked (the person who signed in from it), for the refusal of self-blocking and the history.
 owner_ref uuid,
 kind varchar(8) NOT NULL CHECK(kind IN('BLOCK','UNBLOCK')),
 reason varchar(300) NOT NULL CHECK(char_length(btrim(reason)) BETWEEN 5 AND 300),
 actor_ref uuid NOT NULL,
 command_id uuid NOT NULL,
 occurred_at timestamptz NOT NULL,
 CHECK(owner_ref IS NULL OR owner_ref<>actor_ref),
 UNIQUE(cell_id,actor_ref,command_id)
);
CREATE INDEX device_block_events_device ON medicuria_signin.device_block_events(cell_id,device_hash,occurred_at DESC);
ALTER TABLE medicuria_signin.device_block_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.device_block_events FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.device_block_events
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE TRIGGER device_block_events_append_only BEFORE UPDATE OR DELETE ON medicuria_signin.device_block_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.sign_in_events_append_only();

ALTER TABLE medicuria_signin.audit DROP CONSTRAINT audit_kind_check;
ALTER TABLE medicuria_signin.audit ADD CONSTRAINT audit_kind_check CHECK(kind IN(
 'ACCOUNT_CREATED','SIGNIN_GRANTED','SIGNIN_DENIED','SIGNIN_LOCKED','ACCOUNT_LOCKED',
 'FIRST_SIGNIN_COMPLETED','PIN_SET','PIN_RESET','ACCOUNT_UNLOCKED','SETTINGS_CHANGED','PASSWORD_ONLY_CHANGED',
 'SCREEN_UNLOCKED','SCREEN_UNLOCK_DENIED','RECOVERY_CODE_ISSUED','RECOVERY_DENIED','CREDENTIAL_RECOVERED',
 'ACCOUNT_STATUS_REFUSED','SESSIONS_ENDED','DEVICE_BLOCKED','DEVICE_UNBLOCKED','DEVICE_BLOCKED_REFUSED'));
COMMIT;
