-- MEDICURIA V498 - hospital order-flow settings: how a doctor's order reaches the receiving department.
-- Owner instruction 2026-12-10: a prescription reaches the pharmacy, a laboratory order the laboratory and an imaging order the radiographer
-- straight from the doctor's order; extra hand-offs are hospital settings, not fixed gates.
--  lab_auto_accept   the laboratory order is accepted when it is placed, so its specimens are ready to collect (off: the laboratory accepts by hand)
--  imaging_walk_in   a request whose screening is cleared can be performed without an appointment (off: it must be booked and linked first)
-- Each change is a new version with its author, time and reason; the highest version applies at once. Without a row both are on.
-- Not settings: the screening protocol and its independent review, patient identity at acquisition, the two identifiers and label read-back at
-- collection, the second person at specimen receipt, and result and report verification by a different person.
CREATE TABLE clinical_order_flow_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 lab_auto_accept boolean NOT NULL,
 imaging_walk_in boolean NOT NULL,
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION clinical_order_flow_settings_append_only() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'order-flow settings are append-only' USING ERRCODE='23514'; END $guard$;
CREATE TRIGGER clinical_order_flow_settings_append_only BEFORE UPDATE OR DELETE ON clinical_order_flow_settings FOR EACH ROW EXECUTE FUNCTION clinical_order_flow_settings_append_only();
ALTER TABLE clinical_order_flow_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE clinical_order_flow_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON clinical_order_flow_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION clinical_order_flow_settings_append_only() FROM PUBLIC;

-- The walk-in setting as the lifecycle guard reads it: the caller's own row scope applies (the runtime role reads its facility's rows, R498).
CREATE FUNCTION clinical_order_flow_imaging_walk_in(p_tenant uuid, p_facility uuid) RETURNS boolean LANGUAGE sql STABLE AS $f$
 SELECT COALESCE((SELECT s.imaging_walk_in FROM clinical_order_flow_settings s WHERE s.tenant_id = p_tenant AND s.facility_id = p_facility ORDER BY s.version DESC LIMIT 1), true)
$f$;
REVOKE ALL ON FUNCTION clinical_order_flow_imaging_walk_in(uuid, uuid) FROM PUBLIC;

-- The imaging lifecycle guard of V101, with one more allowed step: REQUESTED -> ACQUIRED for a cleared request when walk-in is allowed.
-- Everything else is unchanged, including "ACQUIRED requires an acquisition record".
CREATE OR REPLACE FUNCTION imaging_requests_update_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'imaging requests are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.request_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.requester_id,NEW.accession_number,NEW.procedure_system,NEW.procedure_code,NEW.procedure_display,
        NEW.modality_code,NEW.priority,NEW.indication,NEW.contrast_required,NEW.screening_config_id,NEW.screening_answers,NEW.created_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.request_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.requester_id,OLD.accession_number,OLD.procedure_system,OLD.procedure_code,OLD.procedure_display,
        OLD.modality_code,OLD.priority,OLD.indication,OLD.contrast_required,OLD.screening_config_id,OLD.screening_answers,OLD.created_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'imaging request content is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'optimistic version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'a cancelled request is final' USING ERRCODE = '23514'; END IF;
 -- Walk-in (V498): a request whose screening is cleared may be performed without an appointment when the hospital's order-flow setting allows it.
 IF OLD.lifecycle_state = 'REQUESTED' AND NEW.lifecycle_state = 'ACQUIRED' THEN
  IF NEW.screening_state NOT IN ('CLEARED','REVIEW_APPROVED') OR NOT clinical_order_flow_imaging_walk_in(NEW.tenant_id, NEW.facility_id) THEN
   RAISE EXCEPTION 'illegal lifecycle transition % -> %', OLD.lifecycle_state, NEW.lifecycle_state USING ERRCODE = '23514';
  END IF;
 ELSIF imaging_lifecycle_rank(NEW.lifecycle_state) IS NULL OR imaging_lifecycle_rank(NEW.lifecycle_state) NOT IN (imaging_lifecycle_rank(OLD.lifecycle_state), imaging_lifecycle_rank(OLD.lifecycle_state) + 1) THEN
  RAISE EXCEPTION 'illegal lifecycle transition % -> %', OLD.lifecycle_state, NEW.lifecycle_state USING ERRCODE = '23514';
 END IF;
 IF NEW.screening_state <> OLD.screening_state THEN
  IF OLD.screening_state <> 'PENDING_REVIEW' OR NEW.screening_state NOT IN ('REVIEW_APPROVED','REVIEW_DECLINED')
     OR NOT EXISTS (SELECT 1 FROM imaging_screening_reviews r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
                    AND r.decision = CASE NEW.screening_state WHEN 'REVIEW_APPROVED' THEN 'APPROVED' ELSE 'DECLINED' END) THEN
   RAISE EXCEPTION 'screening state changes only through a recorded review of a pending screening' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NEW.lifecycle_state <> OLD.lifecycle_state THEN
  IF NEW.lifecycle_state = 'SCHEDULED' AND NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'SCHEDULED requires an active booking' USING ERRCODE = '23514';
  ELSIF NEW.lifecycle_state = 'ACQUIRED' AND NOT EXISTS (SELECT 1 FROM imaging_acquisitions a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.request_id = NEW.request_id) THEN
   RAISE EXCEPTION 'ACQUIRED requires an acquisition record' USING ERRCODE = '23514';
  ELSIF NEW.lifecycle_state = 'REPORTED' AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id
                                                         AND v.kind = 'ORIGINAL' AND v.status IN ('SUBMITTED','VERIFIED')) THEN
   RAISE EXCEPTION 'REPORTED requires a submitted report' USING ERRCODE = '23514';
  ELSIF NEW.lifecycle_state = 'VERIFIED' AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.request_id = NEW.request_id
                                                        AND v.kind = 'ORIGINAL' AND v.status = 'VERIFIED') THEN
   RAISE EXCEPTION 'VERIFIED requires a verified report by a different person' USING ERRCODE = '23514';
  END IF;
 END IF;
 IF NEW.cancelled_at IS NOT NULL THEN
  IF NEW.lifecycle_state <> OLD.lifecycle_state OR OLD.lifecycle_state NOT IN ('REQUESTED','SCHEDULED') THEN
   RAISE EXCEPTION 'cancellation is only possible before acquisition and does not move the lifecycle' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'release the active booking before cancelling' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;

-- The acquisition record guard of V102, with the same walk-in case. Append-only, modality match and patient identity are unchanged.
CREATE OR REPLACE FUNCTION imaging_acquisitions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE r imaging_requests%ROWTYPE; ident text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'acquisition records are append-only' USING ERRCODE = '23514'; END IF;
 SELECT * INTO r FROM imaging_requests WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND request_id = NEW.request_id;
 IF NOT FOUND OR r.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'acquisition needs a live request' USING ERRCODE = '23514'; END IF;
 IF r.lifecycle_state = 'SCHEDULED' THEN
  IF NOT EXISTS (SELECT 1 FROM imaging_bookings b WHERE b.tenant_id = NEW.tenant_id AND b.facility_id = NEW.facility_id AND b.request_id = NEW.request_id AND b.status = 'ACTIVE') THEN
   RAISE EXCEPTION 'acquisition needs an active booking' USING ERRCODE = '23514';
  END IF;
 ELSIF r.lifecycle_state = 'REQUESTED' AND r.screening_state IN ('CLEARED','REVIEW_APPROVED') AND clinical_order_flow_imaging_walk_in(NEW.tenant_id, NEW.facility_id) THEN
  NULL; -- walk-in (V498): cleared screening, no appointment
 ELSE
  RAISE EXCEPTION 'acquisition needs a SCHEDULED request, or a cleared REQUESTED one where walk-in is allowed' USING ERRCODE = '23514';
 END IF;
 IF NEW.modality_code <> r.modality_code THEN RAISE EXCEPTION 'acquired modality differs from the requested modality' USING ERRCODE = '23514'; END IF;
 SELECT identity_status INTO ident FROM patient_master_index WHERE tenant_id = NEW.tenant_id AND patient_id = r.patient_id;
 IF ident IS NULL OR ident = 'MERGED' THEN RAISE EXCEPTION 'the patient identity is not usable (merged or unknown)' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;

-- The new table is covered by the M39 cell write fence (V145).
DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
