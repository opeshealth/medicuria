-- M40 V609 (additive): support requests from any member of staff (2-doctor.html Help "Still stuck?": describe the problem, Send).
-- Owner decision 2026-12-19: every job holds m40:support_request; a request lands in the IT incidents queue (m40:incident_manage) as an
-- OPEN SEV4 incident whose impact is the person's description. This table links the request to its incident and to the person, so the
-- person can see their own requests and how far each has got. Append-only: never changed or deleted. Audit and outbox are written by
-- SupportRequestService in the same transaction as the incident (Db.audit). Idempotent through command_idempotency.
BEGIN;
CREATE TABLE medicuria_reliability.support_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 incident_id uuid NOT NULL,
 reported_by uuid NOT NULL,
 description varchar(500) NOT NULL CHECK(length(btrim(description)) BETWEEN 5 AND 500),
 page varchar(200) CHECK(page IS NULL OR page ~ '^/[A-Za-z0-9/_.-]{0,199}$'),
 reported_at timestamptz NOT NULL,
 UNIQUE(cell_id,facility_id,incident_id),
 FOREIGN KEY(cell_id,facility_id,incident_id) REFERENCES medicuria_reliability.incidents(cell_id,facility_id,id));
CREATE INDEX support_requests_reporter ON medicuria_reliability.support_requests(cell_id,facility_id,reported_by,reported_at DESC);
CREATE FUNCTION medicuria_reliability.support_requests_append_only() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 RAISE EXCEPTION 'm40_immutable_record: a support request is never changed or deleted' USING ERRCODE='integrity_constraint_violation';
END $t$;
CREATE TRIGGER support_requests_append_only BEFORE UPDATE OR DELETE ON medicuria_reliability.support_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_reliability.support_requests_append_only();
REVOKE ALL ON FUNCTION medicuria_reliability.support_requests_append_only() FROM PUBLIC;
ALTER TABLE medicuria_reliability.support_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_reliability.support_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY reliability_scoped_access ON medicuria_reliability.support_requests FOR ALL TO medicuria_reliability_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_reliability.support_requests TO medicuria_reliability_runtime;
COMMIT;
