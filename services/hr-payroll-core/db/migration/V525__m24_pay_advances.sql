-- M24 V525 (additive): salary advances, court attachments (saisies), union dues and staff loans, repaid from pay each month.
-- Payroll prepares a request; a second, independent person approves or refuses it (nobody approves their own pay: V002 session-bound
-- maker-checker plus a row CHECK). The facility settings in force are stamped on the row (max_months, max_percent of the contract base)
-- and the database checks the request against them, so the Java check cannot be bypassed. Content is immutable once written; the only
-- moves are REQUESTED -> APPROVED|REJECTED and APPROVED -> STOPPED|REPAID. Rows are never deleted. Repayments are V526.
-- Version note: V525-V529 are reserved for the payroll registers (advances, part-month, settlement, questions). Apply with the MIGRATION role.
BEGIN;
CREATE TABLE medicuria_hr.pay_advances(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 kind varchar(12) NOT NULL CHECK(kind IN ('ADVANCE','COURT_ORDER','UNION_DUES','LOAN')),
 total_amount numeric(18,4) NOT NULL CHECK(total_amount>0),
 monthly_amount numeric(18,4) NOT NULL CHECK(monthly_amount>0 AND monthly_amount<=total_amount),
 first_month date NOT NULL CHECK(extract(day FROM first_month)=1),
 reference varchar(120) CHECK(reference IS NULL OR length(btrim(reference)) BETWEEN 1 AND 120),
 reason varchar(300) NOT NULL CHECK(length(btrim(reason)) BETWEEN 3 AND 300),
 base_amount numeric(18,4) NOT NULL CHECK(base_amount>0),                  -- the active contract's monthly base when requested
 max_months int NOT NULL CHECK(max_months BETWEEN 1 AND 120),              -- setting advance_max_months, stamped
 max_percent int NOT NULL CHECK(max_percent BETWEEN 1 AND 100),            -- setting advance_max_percent_of_base, stamped
 status varchar(10) NOT NULL CHECK(status IN ('REQUESTED','APPROVED','REJECTED','STOPPED','REPAID')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 stopped_by uuid, stopped_at timestamptz, stop_reason varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT advance_court_reference CHECK(kind<>'COURT_ORDER' OR reference IS NOT NULL),
 CONSTRAINT advance_within_months CHECK(ceil(total_amount/monthly_amount)<=max_months),
 CONSTRAINT advance_within_percent CHECK(monthly_amount*100<=base_amount*max_percent),
 CONSTRAINT advance_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT advance_decided CHECK((status='REQUESTED')=(decided_by IS NULL)),
 CONSTRAINT advance_stopped CHECK((status='STOPPED')=(stopped_by IS NOT NULL) AND (stopped_by IS NULL OR length(btrim(coalesce(stop_reason,'')))>=3)));
CREATE INDEX pay_advances_staff ON medicuria_hr.pay_advances(cell_id,facility_id,staff_id,status);
CREATE TRIGGER pay_advance_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.pay_advances
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');
CREATE FUNCTION medicuria_hr.protect_pay_advance() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: advances are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'REQUESTED' THEN RAISE EXCEPTION 'm24_invalid_transition: an advance starts REQUESTED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF (NEW.id,NEW.cell_id,NEW.facility_id,NEW.staff_id,NEW.kind,NEW.total_amount,NEW.monthly_amount,NEW.first_month,NEW.reference,NEW.reason,NEW.base_amount,NEW.max_months,NEW.max_percent,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.staff_id,OLD.kind,OLD.total_amount,OLD.monthly_amount,OLD.first_month,OLD.reference,OLD.reason,OLD.base_amount,OLD.max_months,OLD.max_percent,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: an advance''s content is immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT ((OLD.status='REQUESTED' AND NEW.status IN ('APPROVED','REJECTED')) OR (OLD.status='APPROVED' AND NEW.status IN ('STOPPED','REPAID')))
 THEN RAISE EXCEPTION 'm24_invalid_transition: advance % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN ('REJECTED','STOPPED','REPAID') AND NEW IS DISTINCT FROM OLD
 THEN RAISE EXCEPTION 'm24_immutable_record: a closed advance is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER pay_advance_protect BEFORE INSERT OR UPDATE OR DELETE ON medicuria_hr.pay_advances
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_pay_advance();
REVOKE ALL ON FUNCTION medicuria_hr.protect_pay_advance() FROM PUBLIC;
DO $rls$
DECLARE rel text;
BEGIN
 FOREACH rel IN ARRAY ARRAY['pay_advances'] LOOP
  EXECUTE format('ALTER TABLE medicuria_hr.%I ENABLE ROW LEVEL SECURITY',rel);
  EXECUTE format('ALTER TABLE medicuria_hr.%I FORCE ROW LEVEL SECURITY',rel);
  EXECUTE format('REVOKE ALL ON medicuria_hr.%I FROM PUBLIC',rel);
  EXECUTE format('CREATE POLICY hr_scoped_access ON medicuria_hr.%I FOR ALL TO medicuria_hr_runtime '||
   'USING (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid) '||
   'WITH CHECK (cell_id = NULLIF(current_setting(''medicuria.cell'',true),'''')::uuid AND facility_id = NULLIF(current_setting(''medicuria.facility'',true),'''')::uuid)',rel);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE ON medicuria_hr.%I TO medicuria_hr_runtime',rel);
 END LOOP;
END $rls$;
SELECT medicuria_hr_fence.m39_attach_cell_write_fence();
COMMIT;
