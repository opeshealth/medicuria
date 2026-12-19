-- M24 V505 (additive): employer charges (employer social-security / contributions the hospital pays on top of gross).
-- They come only from EMPLOYER_CONTRIBUTION components of the approved, versioned rule set; no rate is stored here.
-- Net pay is unchanged by employer charges. Runs and lines calculated before V505 carry 0.
-- Version note: V505 is the next free number in hr-payroll-core (highest was V504). Apply with the DATABASE MIGRATION role.
-- Row-level security: both tables already have FORCE RLS and their facility policies (V001); new columns inherit them.
BEGIN;
ALTER TABLE medicuria_hr.payroll_runs ADD COLUMN total_employer_charges numeric(20,4) NOT NULL DEFAULT 0 CHECK(total_employer_charges>=0);
ALTER TABLE medicuria_hr.payroll_lines ADD COLUMN employer_charges numeric(20,4) NOT NULL DEFAULT 0 CHECK(employer_charges>=0);

-- calculated results stay immutable: the employer total joins the protected columns
CREATE OR REPLACE FUNCTION medicuria_hr.protect_run() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: payroll runs are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.batch_hash IS DISTINCT FROM OLD.batch_hash OR NEW.total_gross IS DISTINCT FROM OLD.total_gross OR NEW.total_net IS DISTINCT FROM OLD.total_net
    OR NEW.rule_set_id IS DISTINCT FROM OLD.rule_set_id OR NEW.period_id IS DISTINCT FROM OLD.period_id OR NEW.prepared_by IS DISTINCT FROM OLD.prepared_by
    OR NEW.staff_count IS DISTINCT FROM OLD.staff_count OR NEW.total_employer_charges IS DISTINCT FROM OLD.total_employer_charges
 THEN RAISE EXCEPTION 'm24_immutable_record: calculated run results are immutable' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF NEW.status<>OLD.status AND NOT (
    (OLD.status='CALCULATED' AND NEW.status IN ('SUBMITTED','REJECTED'))
    OR (OLD.status='SUBMITTED' AND NEW.status IN ('APPROVED','REJECTED'))
    OR (OLD.status='APPROVED' AND NEW.status IN ('REVERSED','RECONCILED')))
 THEN RAISE EXCEPTION 'm24_invalid_transition: run % -> %',OLD.status,NEW.status USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status IN ('REJECTED','REVERSED','RECONCILED') AND NEW.status<>OLD.status
 THEN RAISE EXCEPTION 'm24_immutable_record: terminal run status' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
COMMIT;
