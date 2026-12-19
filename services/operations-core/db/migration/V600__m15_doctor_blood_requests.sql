-- MEDICURIA V600: doctor blood requests (M15). The drawn doctor "Transfusion" request card (2-doctor.html yTx "Request") had no
-- command behind it. A doctor (m15:request) asks the blood bank for a product for one patient; the blood bank (m15:read) sees the
-- request list and later marks it, through its own screens. Contract: contracts/openapi/medicuria-operations-m15-blood-requests-v1.yaml.
-- Additive only. A request is never deleted; it changes status only (REQUESTED -> ACKNOWLEDGED | CANCELLED). Every change writes an
-- append-only event row and an outbox row in the same transaction. Free text (indication) never goes to the outbox.
BEGIN;

CREATE TABLE medicuria_operations.blood_requests(
 request_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 product varchar(24) NOT NULL CHECK(product IN('PACKED_RED_CELLS','WHOLE_BLOOD','PLATELETS','PLASMA')),
 units integer NOT NULL CHECK(units BETWEEN 1 AND 20),
 urgency varchar(16) NOT NULL CHECK(urgency IN('ROUTINE','URGENT','EMERGENCY')),
 haemoglobin_g_dl numeric(4,1) CHECK(haemoglobin_g_dl IS NULL OR haemoglobin_g_dl BETWEEN 0 AND 30),
 indication varchar(1000) NOT NULL CHECK(length(btrim(indication))>=3),
 consent_recorded boolean NOT NULL,
 status varchar(16) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','ACKNOWLEDGED','CANCELLED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 requested_by uuid NOT NULL,
 command_id uuid NOT NULL,
 request_sha256 char(64) NOT NULL CHECK(request_sha256 ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz,
 UNIQUE(cell_id,facility_id,requested_by,command_id),
 UNIQUE(cell_id,facility_id,request_id),
 -- Nobody acknowledges their own request (blood bank is a different person).
 CHECK(decided_by IS NULL OR status<>'ACKNOWLEDGED' OR decided_by<>requested_by)
);
CREATE INDEX blood_requests_recent ON medicuria_operations.blood_requests(cell_id,facility_id,created_at DESC,request_id DESC);

CREATE TABLE medicuria_operations.blood_request_events(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 request_version bigint NOT NULL,
 action varchar(16) NOT NULL CHECK(action IN('REQUESTED','ACKNOWLEDGED','CANCELLED')),
 actor_id uuid NOT NULL,
 command_id uuid NOT NULL,
 evidence_hash char(64) NOT NULL CHECK(evidence_hash ~ '^[a-f0-9]{64}$'),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,request_id) REFERENCES medicuria_operations.blood_requests(cell_id,facility_id,request_id),
 UNIQUE(cell_id,facility_id,request_id,request_version),
 UNIQUE(cell_id,facility_id,event_id)
);
CREATE TABLE medicuria_operations.blood_request_outbox(
 event_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 event_type varchar(40) NOT NULL,
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 published_at timestamptz,
 FOREIGN KEY(cell_id,facility_id,event_id) REFERENCES medicuria_operations.blood_request_events(cell_id,facility_id,event_id)
);
CREATE INDEX blood_request_pending ON medicuria_operations.blood_request_outbox(created_at,event_id) WHERE published_at IS NULL;

-- Identity of a request never changes after it is written; only status, version and decision fields move, one version at a time.
CREATE FUNCTION medicuria_operations.blood_request_guard() RETURNS trigger LANGUAGE plpgsql AS $g$
BEGIN
 IF ROW(NEW.request_id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.product,NEW.units,NEW.urgency,NEW.haemoglobin_g_dl,NEW.indication,
        NEW.consent_recorded,NEW.requested_by,NEW.command_id,NEW.request_sha256,NEW.created_at) IS DISTINCT FROM
    ROW(OLD.request_id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.product,OLD.units,OLD.urgency,OLD.haemoglobin_g_dl,OLD.indication,
        OLD.consent_recorded,OLD.requested_by,OLD.command_id,OLD.request_sha256,OLD.created_at) THEN
  RAISE EXCEPTION 'blood_request_immutable' USING ERRCODE='23514'; END IF;
 IF OLD.status<>'REQUESTED' THEN RAISE EXCEPTION 'blood_request_closed' USING ERRCODE='23514'; END IF;
 IF NEW.version<>OLD.version+1 THEN RAISE EXCEPTION 'blood_request_version_invalid' USING ERRCODE='23514'; END IF;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $g$;
CREATE TRIGGER blood_request_guard BEFORE UPDATE ON medicuria_operations.blood_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_request_guard();
CREATE TRIGGER blood_request_events_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.blood_request_events
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.blood_append_only();

DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['blood_requests','blood_request_events','blood_request_outbox']
 LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_operations.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_operations.%I FROM PUBLIC',rel);
  EXECUTE format(
   'CREATE POLICY operations_scoped_access ON medicuria_operations.%I ' ||
   'FOR ALL TO medicuria_operations_runtime ' ||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) ' ||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid ' ||
   'AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
 END LOOP;
END $rls$;
GRANT SELECT,INSERT,UPDATE ON medicuria_operations.blood_requests TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_request_events TO medicuria_operations_runtime;
GRANT SELECT,INSERT ON medicuria_operations.blood_request_outbox TO medicuria_operations_runtime;
COMMIT;
