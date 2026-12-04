-- Requests for a new OHN Health ID. OHN-02 issues the identifier; Medicuria never creates one. A request waits while OHN is unreachable and the
-- hospital keeps working. An issued identifier only becomes a proposed identity link that a second person approves (X-F-P08).
BEGIN;
CREATE TABLE medicuria_programmes.health_id_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 patient_ref uuid NOT NULL, ohn_identity_ref uuid NOT NULL, proofing_case_ref uuid NOT NULL, language varchar(16) NOT NULL CHECK(language ~ '^[a-z]{2}(-[A-Z]{2})?$'),
 status varchar(8) NOT NULL CHECK(status IN('PENDING','ISSUED','FAILED')), attempts int NOT NULL DEFAULT 0 CHECK(attempts>=0), last_code varchar(80),
 health_id varchar(80), link_id uuid, requested_by uuid NOT NULL, reason varchar(300) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 CHECK(status<>'ISSUED' OR (health_id IS NOT NULL AND link_id IS NOT NULL)));
CREATE UNIQUE INDEX health_id_requests_one_pending ON medicuria_programmes.health_id_requests(cell_id,facility_id,patient_ref) WHERE status='PENDING';
CREATE TRIGGER health_id_requests_row BEFORE UPDATE OR DELETE ON medicuria_programmes.health_id_requests FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_row('status','attempts','last_code','health_id','link_id','updated_at','version');
CREATE TRIGGER health_id_requests_status BEFORE UPDATE ON medicuria_programmes.health_id_requests FOR EACH ROW EXECUTE FUNCTION medicuria_programmes.protect_status('PENDING>PENDING','PENDING>ISSUED','PENDING>FAILED');
CREATE TRIGGER health_id_requests_no_truncate BEFORE TRUNCATE ON medicuria_programmes.health_id_requests FOR EACH STATEMENT EXECUTE FUNCTION medicuria_programmes.forbid_mutation();
ALTER TABLE medicuria_programmes.health_id_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_programmes.health_id_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_programmes.health_id_requests FROM PUBLIC;
CREATE POLICY programmes_scoped_access ON medicuria_programmes.health_id_requests FOR ALL TO medicuria_programmes_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_programmes.health_id_requests TO medicuria_programmes_runtime;
SELECT medicuria_programmes_fence.m39_attach_cell_write_fence();
COMMIT;
