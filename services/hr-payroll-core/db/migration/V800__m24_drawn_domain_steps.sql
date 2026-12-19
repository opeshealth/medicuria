-- M24 V800 (additive): the drawn HR steps that change a record the HR service already owns (9-hr.html).
--  * positions: freeze / unfreeze (a frozen post takes no new hire), shift templates: activate / retire,
--    departments and units: close; each flag is set by the service with its audit event in the same transaction.
--  * steps the drawing marks as a decision (contract end, unit close) are first PROPOSED in domain_step_requests and applied only
--    when a different person approves (maker-checker also bound in PostgreSQL). Nothing is deleted; a decision is final.
-- Apply after V739.
BEGIN;
ALTER TABLE medicuria_hr.positions ADD COLUMN frozen boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.shift_templates ADD COLUMN retired boolean NOT NULL DEFAULT false;
ALTER TABLE medicuria_hr.departments ADD COLUMN closed boolean NOT NULL DEFAULT false;
GRANT UPDATE(retired) ON medicuria_hr.shift_templates TO medicuria_hr_runtime;

CREATE TABLE medicuria_hr.domain_step_requests(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN ('CONTRACT_END','UNIT_CLOSE')),
 target_id uuid NOT NULL,
 effective_date date,
 reason varchar(300) NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 300),
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPROVED','REJECTED')),
 requested_by uuid NOT NULL, decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT domain_step_checker_independent CHECK(decided_by IS NULL OR decided_by<>requested_by),
 CONSTRAINT domain_step_decided CHECK((status='PROPOSED')=(decided_by IS NULL)));
CREATE UNIQUE INDEX one_open_domain_step ON medicuria_hr.domain_step_requests(cell_id,facility_id,kind,target_id) WHERE status='PROPOSED';
CREATE TRIGGER domain_step_maker_checker BEFORE INSERT OR UPDATE ON medicuria_hr.domain_step_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.bind_maker_checker('requested_by','decided_by');
CREATE FUNCTION medicuria_hr.protect_domain_step() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: steps are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.status<>'PROPOSED' THEN RAISE EXCEPTION 'm24_invalid_transition: a step starts PROPOSED' USING ERRCODE='integrity_constraint_violation'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status<>'PROPOSED' OR (NEW.id,NEW.cell_id,NEW.facility_id,NEW.kind,NEW.target_id,NEW.effective_date,NEW.reason,NEW.requested_by,NEW.created_at)
    IS DISTINCT FROM (OLD.id,OLD.cell_id,OLD.facility_id,OLD.kind,OLD.target_id,OLD.effective_date,OLD.reason,OLD.requested_by,OLD.created_at)
 THEN RAISE EXCEPTION 'm24_immutable_record: a decided step is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER domain_step_protect BEFORE UPDATE OR DELETE ON medicuria_hr.domain_step_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_domain_step();
REVOKE ALL ON FUNCTION medicuria_hr.protect_domain_step() FROM PUBLIC;
ALTER TABLE medicuria_hr.domain_step_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.domain_step_requests FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.domain_step_requests FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.domain_step_requests FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.domain_step_requests TO medicuria_hr_runtime;
COMMIT;
