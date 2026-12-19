-- MEDICURIA V1160 (M37 notifications, additive): the patient's portal SMS choice (m18.consent_choice.*_SMS_MESSAGES), received from the
-- portal outbox relay over HTTP (never read from portal tables). Append-only: one row per portal event, the newest row per patient is in force.
-- The row is its own audit record (event id, the relay principal that delivered it, when). Unset means allowed (implied consent); only an
-- explicit withdrawal stops SMS, and the message is then refused with portal_sms_withdrawn and kept in the hospital's local inbox.
BEGIN;
CREATE TABLE medicuria_operations.portal_sms_choices(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_ref uuid NOT NULL,
 given boolean NOT NULL,
 chosen_at timestamptz NOT NULL,
 received_by uuid NOT NULL,
 received_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX m37_portal_sms_choices_now ON medicuria_operations.portal_sms_choices(cell_id,facility_id,subject_ref,chosen_at DESC,event_id DESC);
CREATE FUNCTION medicuria_operations.portal_sms_choice_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'portal_sms_choice_append_only' USING ERRCODE='23514'; END $f$;
CREATE TRIGGER m37_portal_sms_choice_guard BEFORE UPDATE OR DELETE ON medicuria_operations.portal_sms_choices
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.portal_sms_choice_guard();
CREATE TRIGGER m37_portal_sms_choice_no_truncate BEFORE TRUNCATE ON medicuria_operations.portal_sms_choices
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.portal_sms_choice_guard();
ALTER TABLE medicuria_operations.portal_sms_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.portal_sms_choices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.portal_sms_choices FROM PUBLIC;
REVOKE ALL ON FUNCTION medicuria_operations.portal_sms_choice_guard() FROM PUBLIC;
CREATE POLICY operations_scoped_m37_sms_choice ON medicuria_operations.portal_sms_choices FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.portal_sms_choices TO medicuria_operations_runtime;
COMMIT;
