-- M20, drawing 1 "Claims" > "Write off a refused claim" ("Send for approval") and "Approvals".
--  1. A write-off is asked for by one person and decided by another (never the person who asked: also refused here). A refusal keeps its
--     reason. A decided request is frozen and no request is ever deleted.
--  2. The claim guard of V131 refused ADJUDICATED -> CANCELLED, so no claim could be written off at all. It now allows that one step, and
--     only for a claim approved at nothing that has an APPROVED request. Every other rule of the guard is unchanged.
--  3. What billing (M19) gave back to the patient's account is kept on the request: how much of the insurer's share was released, and
--     billing's own reference.
-- The number V1286 was reserved for this work; it follows V562 in the numeric order the migrator applies.
BEGIN;
CREATE TABLE medicuria_insurance.claim_writeoff_requests(
 id uuid PRIMARY KEY,cell_id uuid NOT NULL,facility_id uuid NOT NULL,claim_id uuid NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),currency char(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 reason varchar(240) NOT NULL CHECK(length(btrim(reason))>=1),
 status varchar(10) NOT NULL DEFAULT 'REQUESTED' CHECK(status IN('REQUESTED','APPROVED','REJECTED')),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 requested_by uuid NOT NULL,requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid,decided_at timestamptz,decision_note varchar(240),
 released_minor bigint CHECK(released_minor IS NULL OR released_minor>=0),ledger_ref varchar(160),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,claim_id) REFERENCES medicuria_insurance.claims(cell_id,facility_id,id),
 CHECK((status='REQUESTED')=(decided_by IS NULL)),
 CHECK((status='REQUESTED')=(decided_at IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CHECK(status<>'REJECTED' OR length(btrim(COALESCE(decision_note,'')))>=1),
 CHECK((status='APPROVED')=(released_minor IS NOT NULL))
);
-- One request at a time for a claim; a refused one can be followed by a new one.
CREATE UNIQUE INDEX m20_one_open_claim_writeoff ON medicuria_insurance.claim_writeoff_requests(cell_id,facility_id,claim_id) WHERE status='REQUESTED';
CREATE INDEX m20_claim_writeoff_worklist ON medicuria_insurance.claim_writeoff_requests(cell_id,facility_id,status,requested_at DESC);
CREATE INDEX fkx_claim_writeoff_requests_claim ON medicuria_insurance.claim_writeoff_requests(cell_id,facility_id,claim_id);

CREATE FUNCTION medicuria_insurance.claim_writeoff_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF OLD.status<>'REQUESTED' OR NEW.status NOT IN('APPROVED','REJECTED') OR NEW.version<>OLD.version+1
  OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.claim_id,NEW.amount_minor,NEW.currency,NEW.reason,NEW.requested_by,NEW.requested_at)
   IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.claim_id,OLD.amount_minor,OLD.currency,OLD.reason,OLD.requested_by,OLD.requested_at)
 THEN RAISE EXCEPTION 'm20_claim_writeoff_decided_once' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m20_claim_writeoff_guard BEFORE UPDATE ON medicuria_insurance.claim_writeoff_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.claim_writeoff_guard();
CREATE TRIGGER m20_no_delete BEFORE DELETE ON medicuria_insurance.claim_writeoff_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_insurance.no_delete();
ALTER TABLE medicuria_insurance.claim_writeoff_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_insurance.claim_writeoff_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY scope ON medicuria_insurance.claim_writeoff_requests TO medicuria_insurance_runtime USING
 (cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true))
 WITH CHECK(cell_id::text=current_setting('medicuria.cell',true) AND facility_id::text=current_setting('medicuria.facility',true));
GRANT SELECT,INSERT,UPDATE ON medicuria_insurance.claim_writeoff_requests TO medicuria_insurance_runtime;

-- The guard of V131, unchanged but for the last allowed step.
CREATE OR REPLACE FUNCTION medicuria_insurance.claim_guard() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.version<>OLD.version+1 OR ROW(NEW.id,NEW.cell_id,NEW.facility_id,NEW.patient_ref,NEW.encounter_ref,NEW.coverage_id,
  NEW.payer_id,NEW.prepared_by,NEW.created_at)
  IS DISTINCT FROM ROW(OLD.id,OLD.cell_id,OLD.facility_id,OLD.patient_ref,OLD.encounter_ref,OLD.coverage_id,OLD.payer_id,
  OLD.prepared_by,OLD.created_at)
  OR NEW.claim_version<OLD.claim_version
  OR (NEW.claim_version>OLD.claim_version AND NOT(OLD.status IN('DRAFT','VALIDATED') AND NEW.status='DRAFT' AND NEW.claim_version=OLD.claim_version+1))
  OR (OLD.status IN('SUBMITTED','ADJUDICATED','APPEALED','SETTLED') AND (NEW.claim_version<>OLD.claim_version OR NEW.total_minor<>OLD.total_minor))
  OR NOT((OLD.status='DRAFT' AND NEW.status IN('DRAFT','VALIDATED','CANCELLED')) OR (OLD.status='VALIDATED' AND NEW.status IN('DRAFT','SUBMITTED','CANCELLED'))
         OR (OLD.status='SUBMITTED' AND NEW.status='ADJUDICATED') OR (OLD.status='ADJUDICATED' AND NEW.status IN('APPEALED','SETTLED'))
         OR (OLD.status='APPEALED' AND NEW.status='ADJUDICATED')
         -- Written off: refused in full, and another person approved the request.
         OR (OLD.status='ADJUDICATED' AND NEW.status='CANCELLED' AND OLD.approved_minor=0 AND NEW.approved_minor=0
             AND EXISTS(SELECT 1 FROM medicuria_insurance.claim_writeoff_requests r WHERE r.cell_id=OLD.cell_id AND r.facility_id=OLD.facility_id
                        AND r.claim_id=OLD.id AND r.status='APPROVED')))
 THEN RAISE EXCEPTION 'm20_invalid_claim_transition' USING ERRCODE='23514';END IF;
 RETURN NEW;
END $f$;

-- M39 cell write fence on the new table (an already fenced table is skipped).
DO $fence$
BEGIN
 IF to_regprocedure('medicuria_insurance_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM medicuria_insurance_fence.m39_attach_cell_write_fence();
 END IF;
END $fence$;
COMMIT;
