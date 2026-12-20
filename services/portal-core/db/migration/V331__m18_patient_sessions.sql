-- MEDICURIA M18 V331: drawing 20 "My profile > Security > Open sessions". The portal records each patient sign-in session it serves
-- (a SHA-256 of the session id from the patient token, never the token), with the device family and when it was last used. The patient
-- can sign a session out: it is ended and every later request carrying it is refused. Rows are never deleted; an ended row never changes.
BEGIN;
CREATE TABLE medicuria_portal.patient_sessions(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 account_id uuid NOT NULL,
 session_hash char(64) NOT NULL CHECK(session_hash ~ '^[0-9a-f]{64}$'),
 device varchar(80) NOT NULL CHECK(length(btrim(device))>=1),
 first_seen timestamptz NOT NULL DEFAULT clock_timestamp(),last_seen timestamptz NOT NULL DEFAULT clock_timestamp(),
 ended_at timestamptz,ended_by uuid,
 UNIQUE(cell_id,facility_id,account_id,session_hash),
 CHECK((ended_at IS NULL)=(ended_by IS NULL)),
 CHECK(last_seen>=first_seen));
CREATE INDEX m18_patient_sessions_open ON medicuria_portal.patient_sessions(cell_id,facility_id,account_id,last_seen DESC);
CREATE FUNCTION medicuria_portal.patient_session_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'portal_patient_session_no_delete' USING ERRCODE='23514';END IF;
 IF OLD.ended_at IS NOT NULL
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.account_id,NEW.session_hash,NEW.device,NEW.first_seen)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.account_id,OLD.session_hash,OLD.device,OLD.first_seen)
 THEN RAISE EXCEPTION 'portal_patient_session_change_denied' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m18_patient_session_guard BEFORE UPDATE OR DELETE ON medicuria_portal.patient_sessions
 FOR EACH ROW EXECUTE FUNCTION medicuria_portal.patient_session_guard();
ALTER TABLE medicuria_portal.patient_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_portal.patient_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY cell_facility_boundary ON medicuria_portal.patient_sessions TO medicuria_portal_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_portal.patient_sessions TO medicuria_portal_runtime;
REVOKE ALL ON FUNCTION medicuria_portal.patient_session_guard() FROM PUBLIC;
COMMIT;
