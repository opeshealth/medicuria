-- V148 - M12 imaging: which examinations an M02 imaging resource may perform, and the requesting clinician's receipt of a verified or amended report. Additive; authority-free
-- (the existing R100/R102/R104 policies and grants already cover these tables).
-- SCHEDULING_RESOURCE: config_key is the M02 resource code; content is {"<DICOM modality>":{"<procedure system>":["<code>",...]}}. It ships EMPTY and is governed (maker-checker, V100),
-- so no examination can be booked until the facility has approved what each room or scanner performs (IHE SWF Scheduled Procedure Step: modality, station, procedure).
ALTER TABLE imaging_config_items DROP CONSTRAINT imaging_config_items_config_kind_check;
ALTER TABLE imaging_config_items ADD CONSTRAINT imaging_config_items_config_kind_check
 CHECK (config_kind IN ('SCREENING_PROTOCOL','REPORT_TEMPLATE','CRITICAL_FINDING_DEFINITION','SCHEDULING_RESOURCE'));

CREATE FUNCTION imaging_bookings_resource_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM imaging_requests r JOIN imaging_config_items c
   ON c.tenant_id = r.tenant_id AND c.facility_id = r.facility_id AND c.config_kind = 'SCHEDULING_RESOURCE' AND c.config_key = NEW.resource_ref AND c.status = 'ACTIVE'
   WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id
     AND jsonb_typeof(c.content #> ARRAY[r.modality_code, r.procedure_system]) = 'array'
     AND (c.content #> ARRAY[r.modality_code, r.procedure_system]) ? r.procedure_code) THEN
  RAISE EXCEPTION 'the scheduled resource is not approved for the requested examination' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_bookings_resource_guard BEFORE INSERT ON imaging_bookings FOR EACH ROW EXECUTE FUNCTION imaging_bookings_resource_guard();

-- The receipt is one more event of the append-only, hash-chained ledger. Only the requesting clinician can record it, and only for a verified version of that request.
ALTER TABLE imaging_events DROP CONSTRAINT imaging_events_event_type_check;
ALTER TABLE imaging_events ADD CONSTRAINT imaging_events_event_type_check
 CHECK (event_type IN ('REQUESTED','SCREENING_REVIEWED','BOOKED','BOOKING_RELEASED','ACQUIRED','CANCELLED','REPORT_DRAFTED','REPORT_EDITED',
   'REPORT_SUBMITTED','REPORT_VERIFIED','REPORT_RETURNED','CRITICAL_FINDING_FLAGGED','PACS_LAUNCHED','PACS_LAUNCH_REFUSED','REPORT_ACKNOWLEDGED'));

CREATE FUNCTION imaging_events_acknowledgement_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM imaging_requests r JOIN imaging_report_versions v ON v.tenant_id = r.tenant_id AND v.facility_id = r.facility_id AND v.request_id = r.request_id
   WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.request_id = NEW.request_id AND r.requester_id = NEW.actor_id
     AND v.status = 'VERIFIED' AND v.version_id::text = NEW.detail->>'versionId') THEN
  RAISE EXCEPTION 'only the requesting clinician acknowledges a verified report' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER imaging_events_acknowledgement_guard BEFORE INSERT ON imaging_events
 FOR EACH ROW WHEN (NEW.event_type = 'REPORT_ACKNOWLEDGED') EXECUTE FUNCTION imaging_events_acknowledgement_guard();
