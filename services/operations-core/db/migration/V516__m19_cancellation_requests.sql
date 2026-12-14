-- M19 V516: invoice cancellation by request and decision (billing approvals: credit, exemption and cancellation kinds).
-- Credit and exemption already have records and a maker-checker decision (m19_coverages, PaymentClearance); cancellation did
-- not: cancelling was one person's direct act. Now a person with m19:cancel_invoice asks (reason required) and a different
-- person with m19:refund_approve decides; nobody decides their own request (Java check plus the CHECK below). Approving runs
-- the same guards as a direct cancellation (DRAFT, or ISSUED with no payment, payer allocation or in-flight payment; charges
-- return to POSTED). The request row never changes its invoice or reason and never goes backwards.
BEGIN;
CREATE TABLE medicuria_operations.m19_cancellation_requests(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 request_id uuid NOT NULL,
 invoice_id uuid NOT NULL,
 account_id uuid NOT NULL,
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>0),
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL,
 requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,
 decided_at timestamptz,
 decision_note varchar(240),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 PRIMARY KEY(cell_id,facility_id,request_id),
 FOREIGN KEY(cell_id,facility_id,invoice_id) REFERENCES medicuria_operations.m19_invoices(cell_id,facility_id,invoice_id),
 FOREIGN KEY(cell_id,facility_id,account_id) REFERENCES medicuria_operations.m19_accounts(cell_id,facility_id,account_id),
 CONSTRAINT m19_cancellation_decider CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT m19_cancellation_shape CHECK((status='REQUESTED')=(decided_by IS NULL) AND (decided_by IS NULL)=(decided_at IS NULL))
);
CREATE UNIQUE INDEX m19_cancellation_one_open ON medicuria_operations.m19_cancellation_requests(cell_id,facility_id,invoice_id) WHERE status='REQUESTED';
CREATE INDEX m19_cancellation_invoice ON medicuria_operations.m19_cancellation_requests(cell_id,facility_id,invoice_id);
CREATE INDEX m19_cancellation_open ON medicuria_operations.m19_cancellation_requests(cell_id,facility_id,status,requested_at);
CREATE FUNCTION medicuria_operations.m19_cancellation_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE strip text[]:=ARRAY['status','version','decided_by','decided_at','decision_note'];
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm19_cancellation_no_delete' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF (to_jsonb(NEW)-strip) IS DISTINCT FROM (to_jsonb(OLD)-strip) OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm19_cancellation_frozen' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='REQUESTED' AND NEW.status IN('APPROVED','REJECTED') THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'm19_cancellation_invalid_transition' USING ERRCODE='integrity_constraint_violation';
END $f$;
CREATE TRIGGER m19_cancellation_guard BEFORE UPDATE OR DELETE ON medicuria_operations.m19_cancellation_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_cancellation_guard();

DO $g$
BEGIN
 ALTER TABLE medicuria_operations.m19_cancellation_requests ENABLE ROW LEVEL SECURITY;
 ALTER TABLE medicuria_operations.m19_cancellation_requests FORCE ROW LEVEL SECURITY;
 REVOKE ALL ON medicuria_operations.m19_cancellation_requests FROM PUBLIC;
 CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_cancellation_requests FOR ALL TO medicuria_operations_runtime
  USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
  WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
 GRANT SELECT,INSERT,UPDATE ON medicuria_operations.m19_cancellation_requests TO medicuria_operations_runtime;
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
