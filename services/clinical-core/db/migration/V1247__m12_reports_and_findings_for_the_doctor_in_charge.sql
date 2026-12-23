-- MEDICURIA V1247 (M12, additive): a colleague may take over a report, and two safety questions are kept.
--  * REPORT_ACKNOWLEDGED: the requesting clinician, or a doctor who has the patient in care. The service checks the care list and writes the
--    capacity in the event (detail.capacity = 'CARE_TEAM'), so the ledger always says in which capacity the report was read.
--  * imaging_requests.screening_confirm_reason: why the doctor clears a request although the patient is, or may be, pregnant. The doctor
--    decides; the reason stays with the request.
--  * imaging_settings.arrival_questions_required (default false): with it on, no scan is recorded before the safety questions were asked at
--    arrival. Off, the screens warn. The rule of V1187 (a screening waiting for review or declined refuses the scan) does not change.
-- No new grant: the columns belong to tables whose scoped SELECT and INSERT the runtime role already holds.
BEGIN;
ALTER TABLE imaging_requests ADD COLUMN screening_confirm_reason text
 CHECK (screening_confirm_reason IS NULL OR length(btrim(screening_confirm_reason)) BETWEEN 3 AND 500);
ALTER TABLE imaging_settings ADD COLUMN arrival_questions_required boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION imaging_events_acknowledgement_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM imaging_requests r JOIN imaging_report_versions v ON v.tenant_id = r.tenant_id AND v.facility_id = r.facility_id AND v.request_id = r.request_id
   WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
     AND (r.requester_id = NEW.actor_id OR NEW.detail->>'capacity' = 'CARE_TEAM')
     AND v.status = 'VERIFIED' AND v.version_id::text = NEW.detail->>'versionId') THEN
  RAISE EXCEPTION 'only the requesting clinician or the care team acknowledges a verified report' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;

CREATE OR REPLACE FUNCTION imaging_acquisitions_arrival_screening_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE latest_outcome text;
BEGIN
 SELECT s.outcome INTO latest_outcome FROM imaging_arrival_screenings s WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.request_id = NEW.request_id
  ORDER BY s.recorded_at DESC, s.screening_id DESC LIMIT 1;
 IF latest_outcome IN ('REVIEW','DECLINED') THEN
  RAISE EXCEPTION 'the arrival safety screening is not cleared' USING ERRCODE = '23514'; END IF;
 IF latest_outcome IS NULL AND COALESCE((SELECT st.arrival_questions_required FROM imaging_settings st
     WHERE st.tenant_id = NEW.tenant_id AND st.facility_id = NEW.facility_id ORDER BY st.version DESC LIMIT 1), false) THEN
  RAISE EXCEPTION 'the safety questions were not asked at arrival (facility setting)' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
COMMIT;
