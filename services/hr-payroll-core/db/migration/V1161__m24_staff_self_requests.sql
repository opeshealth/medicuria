-- M24 V1161 (additive): staff phone, drawing 20. A member of staff asks HR for something about themselves that only HR may do:
--  CARD_LOST              "My staff card" > "Report the card lost": HR revokes the card (POST staff/{id}/card/revoke) and decides the request.
--  ATTENDANCE_CORRECTION  "Clock in and out" > "Ask a correction": the attendance office checks it and records the correction.
-- The request is the person's own (self_staff() in Java); another person decides it (never the requester: Java and the CHECK below).
-- Decided requests are frozen. RLS forced, runtime role may only SELECT, INSERT and UPDATE the open row. Apply after V761.
BEGIN;
CREATE TABLE medicuria_hr.staff_self_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 staff_id uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN ('CARD_LOST','ATTENDANCE_CORRECTION')),
 work_date date, clock_in time, clock_out time,
 reason varchar(300) NOT NULL CHECK(length(btrim(reason))>=3),
 status varchar(10) NOT NULL DEFAULT 'SUBMITTED' CHECK(status IN ('SUBMITTED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL, requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(kind<>'ATTENDANCE_CORRECTION' OR work_date IS NOT NULL),
 CHECK((status='SUBMITTED')=(decided_by IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>requested_by),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id));
CREATE INDEX staff_self_requests_open ON medicuria_hr.staff_self_requests(cell_id,facility_id,status,requested_at DESC);
CREATE INDEX staff_self_requests_staff ON medicuria_hr.staff_self_requests(cell_id,facility_id,staff_id,requested_at DESC);
CREATE FUNCTION medicuria_hr.protect_self_request() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' OR OLD.status<>'SUBMITTED' OR NEW.staff_id<>OLD.staff_id OR NEW.kind<>OLD.kind OR NEW.reason<>OLD.reason
    OR NEW.requested_by<>OLD.requested_by OR NEW.work_date IS DISTINCT FROM OLD.work_date
 THEN RAISE EXCEPTION 'm24_immutable_record: a decided self-service request is never changed or deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER self_request_protect BEFORE UPDATE OR DELETE ON medicuria_hr.staff_self_requests FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_self_request();
REVOKE ALL ON FUNCTION medicuria_hr.protect_self_request() FROM PUBLIC;
ALTER TABLE medicuria_hr.staff_self_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_self_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.staff_self_requests FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_self_requests FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.staff_self_requests TO medicuria_hr_runtime;
COMMIT;
