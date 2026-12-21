-- MEDICURIA V1167 - M11 laboratory hand-offs (drawing 6-laboratory.html). Additive: one new table, new columns, new guards; no row is changed.
-- R1167 holds the grants and row policies.
--
-- 1. Analyser result, two people. "Accept" on the Analyser results page puts the machine's value into the result; "it then waits for validation by
--    another person". lab_result_acceptances keeps who accepted it (append-only). A result that came from an analyser is VERIFIED only after an
--    acceptance, and never by the person who accepted it.
-- 2. Critical result told by telephone. The laboratory records that the clinician read the result back. The row names the clinician who was told and the
--    laboratory person who recorded it, and needs a recorded REACHED call to that clinician. Before the escalation only the requesting doctor counts.
-- 3. Two hospital settings in lab_settings_versions, both ON unless the hospital changes them, as drawn. The guards below read the same row as the service:
--      analyser_second_person  OFF = one qualified person may accept and verify an analyser result in one step (as before this migration)
--      phone_acknowledgement   OFF = only the doctor's own session, or a holder of the escalated alert, may acknowledge
-- Never settings: a person never verifies what they entered or accepted, and nobody records themselves as the clinician who was told.
BEGIN;
ALTER TABLE lab_settings_versions
 ADD COLUMN analyser_second_person boolean NOT NULL DEFAULT true,
 ADD COLUMN phone_acknowledgement boolean NOT NULL DEFAULT true;

CREATE TABLE lab_result_acceptances (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 acceptance_id uuid NOT NULL,
 command_id uuid NOT NULL,
 result_id uuid NOT NULL,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 critical_told_to text CHECK (critical_told_to IS NULL OR length(btrim(critical_told_to)) BETWEEN 2 AND 200),
 accepted_by uuid NOT NULL,
 accepted_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, acceptance_id),
 UNIQUE (tenant_id, facility_id, command_id),
 CONSTRAINT lab_result_acceptances_one_per_result UNIQUE (tenant_id, facility_id, result_id),
 FOREIGN KEY (tenant_id, facility_id, result_id) REFERENCES lab_results(tenant_id, facility_id, result_id)
);
ALTER TABLE lab_result_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_result_acceptances FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_result_acceptances FROM PUBLIC;
CREATE TRIGGER lab_result_acceptances_append_only BEFORE UPDATE OR DELETE ON lab_result_acceptances FOR EACH ROW EXECUTE FUNCTION lab_append_only_guard();

-- Only a waiting analyser result is accepted; the integration identity that sent it cannot accept it; a critical value names the person told.
CREATE FUNCTION lab_result_acceptances_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE st text; src text; enterer uuid; interp text;
BEGIN
 SELECT status, source, entered_by, interpretation INTO st, src, enterer, interp FROM lab_results
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF st IS DISTINCT FROM 'ENTERED' OR src IS DISTINCT FROM 'INBOUND_SUBMISSION' THEN
  RAISE EXCEPTION 'only a waiting analyser result can be accepted' USING ERRCODE = '23514';
 END IF;
 IF enterer = NEW.accepted_by THEN RAISE EXCEPTION 'separation of duties: the sender of an analyser result cannot accept it' USING ERRCODE = '23514'; END IF;
 IF interp IN ('CRITICAL_LOW','CRITICAL_HIGH') AND NEW.critical_told_to IS NULL THEN
  RAISE EXCEPTION 'a critical analyser value names the person who was told' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_result_acceptances_guard BEFORE INSERT ON lab_result_acceptances FOR EACH ROW EXECUTE FUNCTION lab_result_acceptances_guard();
REVOKE ALL ON FUNCTION lab_result_acceptances_guard() FROM PUBLIC;

-- The verification row says when the hospital's setting let one person do both steps. The trigger sets it; a caller cannot.
ALTER TABLE lab_result_verifications ADD COLUMN acceptance_waived boolean NOT NULL DEFAULT false;
CREATE FUNCTION lab_result_verifications_second_person() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE src text; accepter uuid; second_person boolean;
BEGIN
 NEW.acceptance_waived := false;
 IF NEW.decision <> 'VERIFIED' THEN RETURN NEW; END IF;
 SELECT source INTO src FROM lab_results WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF src IS DISTINCT FROM 'INBOUND_SUBMISSION' THEN RETURN NEW; END IF;
 SELECT accepted_by INTO accepter FROM lab_result_acceptances WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF accepter = NEW.verifier_id THEN RAISE EXCEPTION 'separation of duties: the person who accepted an analyser result cannot verify it' USING ERRCODE = '23514'; END IF;
 IF accepter IS NULL THEN
  SELECT analyser_second_person INTO second_person FROM lab_settings_versions
   WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
  IF coalesce(second_person, true) THEN RAISE EXCEPTION 'acceptance_required' USING ERRCODE = '23514'; END IF;
  NEW.acceptance_waived := true;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_result_verifications_second_person BEFORE INSERT ON lab_result_verifications FOR EACH ROW EXECUTE FUNCTION lab_result_verifications_second_person();
REVOKE ALL ON FUNCTION lab_result_verifications_second_person() FROM PUBLIC;

-- How a critical result was acknowledged. NULL on rows written before this migration.
ALTER TABLE lab_critical_notifications
 ADD COLUMN ack_channel text CHECK (ack_channel IS NULL OR ack_channel IN ('RECIPIENT','ESCALATED','PHONE_READ_BACK')),
 ADD COLUMN told_staff_id uuid;
ALTER TABLE lab_critical_notifications ADD CONSTRAINT lab_critical_notifications_channel_check CHECK (
 (ack_channel IS NULL OR status = 'ACKNOWLEDGED')
 AND (ack_channel IS NOT DISTINCT FROM 'PHONE_READ_BACK') = (told_staff_id IS NOT NULL)
 AND (told_staff_id IS NULL OR told_staff_id <> acknowledged_by));
CREATE FUNCTION lab_critical_phone_ack_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE allowed boolean;
BEGIN
 IF NEW.ack_channel IS DISTINCT FROM 'PHONE_READ_BACK' THEN RETURN NEW; END IF;
 SELECT phone_acknowledgement INTO allowed FROM lab_settings_versions
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id ORDER BY version DESC LIMIT 1;
 IF NOT coalesce(allowed, true) THEN RAISE EXCEPTION 'phone_ack_off' USING ERRCODE = '23514'; END IF;
 IF NEW.escalated_at IS NULL AND NEW.told_staff_id <> NEW.recipient_id THEN
  RAISE EXCEPTION 'before the escalation only the requesting doctor counts as told' USING ERRCODE = '23514';
 END IF;
 IF NOT EXISTS (SELECT 1 FROM lab_critical_attempts t WHERE t.tenant_id = NEW.tenant_id AND t.facility_id = NEW.facility_id
   AND t.notification_id = NEW.notification_id AND t.outcome_code = 'REACHED' AND t.reached_staff_id = NEW.told_staff_id) THEN
  RAISE EXCEPTION 'a telephoned acknowledgement needs a recorded call that reached this clinician' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_critical_phone_ack_guard BEFORE UPDATE ON lab_critical_notifications FOR EACH ROW EXECUTE FUNCTION lab_critical_phone_ack_guard();
REVOKE ALL ON FUNCTION lab_critical_phone_ack_guard() FROM PUBLIC;

-- The new table takes the M39 cell write fence like every other clinical table (same idempotent call as V1155).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
