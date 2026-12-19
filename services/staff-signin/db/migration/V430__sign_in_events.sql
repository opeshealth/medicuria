-- Sign-in history for "My profile > Security: last sign-in and devices" (2-doctor.html). Owner decision 2026-12-19: staff-signin records
-- each sign-in attempt on a known account (time, a short device label, the client address, success or not) in an append-only table.
-- Read back only for the person themselves, last 30, through the web server's back channel for the user_ref of its verified session.
-- No secret, no typed password and no full browser string is stored: the device label is a short summary ("Chrome on Android").
-- Same cell row security as V003. Rows are never changed or deleted by the service.
BEGIN;
CREATE TABLE medicuria_signin.sign_in_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL,
 user_ref uuid NOT NULL,
 occurred_at timestamptz NOT NULL,
 succeeded boolean NOT NULL,
 device_label varchar(60) NOT NULL CHECK(char_length(btrim(device_label)) BETWEEN 1 AND 60),
 client_address varchar(45) CHECK(client_address IS NULL OR client_address ~ '^[0-9A-Fa-f:.]{2,45}$')
);
CREATE INDEX sign_in_events_person ON medicuria_signin.sign_in_events(cell_id,user_ref,occurred_at DESC);
ALTER TABLE medicuria_signin.sign_in_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_signin.sign_in_events FORCE ROW LEVEL SECURITY;
CREATE POLICY signin_cell ON medicuria_signin.sign_in_events
 USING (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid)
 WITH CHECK (cell_id = nullif(current_setting('medicuria.signin_cell', true), '')::uuid);
CREATE FUNCTION medicuria_signin.sign_in_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 RAISE EXCEPTION 'sign-in events are append-only' USING ERRCODE='23514';
END $t$;
CREATE TRIGGER sign_in_events_append_only BEFORE UPDATE OR DELETE ON medicuria_signin.sign_in_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_signin.sign_in_events_append_only();
REVOKE ALL ON FUNCTION medicuria_signin.sign_in_events_append_only() FROM PUBLIC;
COMMIT;
