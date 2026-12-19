-- MEDICURIA V741 - M11 specimen collection comment (drawing 3-nurse.html, Samples: "Comment" on Collect sample). Additive; grants and row
-- policies are R741. At most one comment per specimen, written in the same transaction as POST specimens/{id}/collect by
-- org.medicuria.laboratory.LabOrderService.collect (audit and outbox in that transaction). Append-only: the runtime role gets SELECT + INSERT.
-- A separate table keeps the V091 collection guard (collection facts are final) untouched.
CREATE TABLE lab_specimen_collect_comments (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 specimen_id uuid NOT NULL,
 comment text NOT NULL CHECK (comment = btrim(comment) AND length(comment) BETWEEN 1 AND 500),
 written_by uuid NOT NULL,
 written_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, specimen_id),
 FOREIGN KEY (tenant_id, facility_id, specimen_id) REFERENCES lab_specimens(tenant_id, facility_id, specimen_id)
);
ALTER TABLE lab_specimen_collect_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_specimen_collect_comments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_specimen_collect_comments FROM PUBLIC;
