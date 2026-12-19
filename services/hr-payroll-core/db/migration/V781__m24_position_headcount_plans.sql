-- M24 V781 (additive): planned headcount per position (establishment), maker-checker. Drawing 12-director "Posts vacant".
-- An HR officer (m24:staff_manage) proposes how many people a position should have; a different person (m24:staff_approve) approves or
-- refuses it. The position's plan in force is its latest APPROVED row. Vacant posts = planned headcount less active staff in the position.
-- Rows are only added; the one permitted change is PROPOSED -> APPROVED/REFUSED, once, by someone other than the proposer (checked here
-- and in Java). Nothing is deleted. FORCE row-level security by cell and facility. Apply after V761.
BEGIN;
CREATE TABLE medicuria_hr.position_headcount_plans(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, position_id uuid NOT NULL,
 planned_headcount integer NOT NULL CHECK(planned_headcount BETWEEN 0 AND 10000),
 reason varchar(300),
 status varchar(10) NOT NULL DEFAULT 'PROPOSED' CHECK(status IN ('PROPOSED','APPROVED','REFUSED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,position_id) REFERENCES medicuria_hr.positions(cell_id,facility_id,id),
 CHECK((status='PROPOSED')=(decided_by IS NULL)),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK(status<>'REFUSED' OR length(btrim(COALESCE(decision_note,'')))>0));
CREATE INDEX position_headcount_plans_latest ON medicuria_hr.position_headcount_plans(cell_id,facility_id,position_id,decided_at DESC);
CREATE FUNCTION medicuria_hr.protect_headcount_plan() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'm24_immutable_record: a headcount plan is never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'PROPOSED' OR NEW.status='PROPOSED' OR NEW.id<>OLD.id OR NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id
    OR NEW.position_id<>OLD.position_id OR NEW.planned_headcount<>OLD.planned_headcount OR NEW.proposed_by<>OLD.proposed_by
    OR NEW.proposed_at<>OLD.proposed_at OR NEW.reason IS DISTINCT FROM OLD.reason OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm24_immutable_record: a headcount plan is only decided once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER headcount_plan_protect BEFORE UPDATE OR DELETE ON medicuria_hr.position_headcount_plans
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_headcount_plan();
REVOKE ALL ON FUNCTION medicuria_hr.protect_headcount_plan() FROM PUBLIC;
ALTER TABLE medicuria_hr.position_headcount_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.position_headcount_plans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.position_headcount_plans FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.position_headcount_plans FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.position_headcount_plans TO medicuria_hr_runtime;
COMMIT;
