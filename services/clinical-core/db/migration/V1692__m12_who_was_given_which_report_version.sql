-- MEDICURIA V1692 (M12, additive): which version of an imaging report was given to whom.
-- Until now one handover was kept on the request (V509), once and for ever: after a correction nobody could record that the corrected report was given out,
-- and nothing said that the patient still holds the earlier one.
--  1. imaging_report_handovers: one row per handover, naming the report version. Rows are only added. The first handover stays on the request as before.
--  2. imaging_current_report_version / imaging_patient_report_version: the verified version in force, and the one the patient (or a representative) holds.
--     A handover recorded before this file counts for the version that was verified at that time. Nothing stored is changed.
-- Record keeping, not a setting. Apply R1692 straight after this file, before the service. Undo: db/undo/U1692.
BEGIN;
CREATE TABLE imaging_report_handovers (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 handover_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_id uuid NOT NULL,
 version_id uuid NOT NULL,
 version_no integer NOT NULL CHECK (version_no >= 1),
 released_to_code text NOT NULL CHECK (released_to_code IN ('ORDERING_DOCTOR','ORDERING_DOCTOR_AND_PATIENT','ORDERING_DOCTOR_AND_REPRESENTATIVE')),
 collector_name text CHECK (collector_name IS NULL OR length(btrim(collector_name)) BETWEEN 1 AND 120),
 identity_checked boolean NOT NULL CHECK (identity_checked),
 handed_by uuid NOT NULL,
 handed_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9:._/#-]{8,200}$'),
 PRIMARY KEY (tenant_id, facility_id, handover_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, version_id, released_to_code),
 FOREIGN KEY (tenant_id, facility_id, request_id) REFERENCES imaging_requests(tenant_id, facility_id, request_id),
 FOREIGN KEY (tenant_id, facility_id, version_id) REFERENCES imaging_report_versions(tenant_id, facility_id, version_id),
 CHECK (released_to_code = 'ORDERING_DOCTOR' OR collector_name IS NOT NULL)
);
CREATE INDEX imaging_report_handovers_request_idx ON imaging_report_handovers(tenant_id, facility_id, request_id, version_no DESC);
ALTER TABLE imaging_report_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE imaging_report_handovers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON imaging_report_handovers FROM PUBLIC;
COMMENT ON TABLE imaging_report_handovers IS 'Each time an imaging report was given out: the version, to whom, who collected it and who gave it; rows are only added';

CREATE FUNCTION imaging_current_report_version(t uuid, f uuid, request uuid) RETURNS integer LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT max(v.version_no) FROM imaging_report_versions v WHERE v.tenant_id = t AND v.facility_id = f AND v.request_id = request AND v.status = 'VERIFIED'
$$;
CREATE FUNCTION imaging_patient_report_version(t uuid, f uuid, request uuid) RETURNS integer LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
 SELECT coalesce(
  (SELECT max(h.version_no) FROM imaging_report_handovers h WHERE h.tenant_id = t AND h.facility_id = f AND h.request_id = request AND h.released_to_code <> 'ORDERING_DOCTOR'),
  (SELECT max(v.version_no) FROM imaging_requests r JOIN imaging_report_versions v ON v.tenant_id = r.tenant_id AND v.facility_id = r.facility_id AND v.request_id = r.request_id
    WHERE r.tenant_id = t AND r.facility_id = f AND r.request_id = request AND r.released_to_code <> 'ORDERING_DOCTOR' AND v.status = 'VERIFIED' AND v.verified_at <= r.released_at))
$$;
REVOKE ALL ON FUNCTION imaging_current_report_version(uuid,uuid,uuid), imaging_patient_report_version(uuid,uuid,uuid) FROM PUBLIC;

CREATE FUNCTION imaging_report_handovers_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'a handover of a report is never changed or deleted' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.version_id = NEW.version_id
   AND v.request_id = NEW.request_id AND v.version_no = NEW.version_no AND v.status = 'VERIFIED')
   OR NEW.version_no IS DISTINCT FROM imaging_current_report_version(NEW.tenant_id, NEW.facility_id, NEW.request_id) THEN
  RAISE EXCEPTION 'only the verified report in force is given out' USING ERRCODE = '23514'; END IF;
 IF EXISTS (SELECT 1 FROM imaging_critical_alerts a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.request_id = NEW.request_id AND a.status = 'OPEN') THEN
  RAISE EXCEPTION 'an unacknowledged critical finding is communicated before release' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
REVOKE ALL ON FUNCTION imaging_report_handovers_guard() FROM PUBLIC;
CREATE TRIGGER imaging_report_handovers_guard BEFORE INSERT OR UPDATE OR DELETE ON imaging_report_handovers FOR EACH ROW EXECUTE FUNCTION imaging_report_handovers_guard();

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
