-- M24 V1520 (additive): head of department, changed through HR (drawing 12-director "Change head").
-- A person holding m24:department_head_manage names a new head. With the facility setting department_head_two_person = 0 (default)
-- the change is APPLIED at once by that person; with 1 it is PROPOSED and a different person holding m24:staff_approve applies or refuses it.
-- The setting value is stamped on the row (two_person) so the database enforces the same rule as Java: nobody decides their own proposal
-- (decided_by <> proposed_by, always), and a row applied without a decider exists only when two_person was off.
-- The head in force is the latest APPLIED row of the department. Rows are only added; the one permitted change is PROPOSED ->
-- APPLIED/REFUSED, once. Nothing is deleted. FORCE row-level security by cell and facility. Audit and outbox are written by Db.audit.
BEGIN;
CREATE TABLE medicuria_hr.department_head_changes(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 department_id uuid NOT NULL, head_staff_id uuid NOT NULL,
 reason varchar(300),
 two_person boolean NOT NULL,
 status varchar(10) NOT NULL CHECK(status IN ('PROPOSED','APPLIED','REFUSED')),
 proposed_by uuid NOT NULL, proposed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 decided_by uuid, decided_at timestamptz, decision_note varchar(300),
 applied_at timestamptz,
 version bigint NOT NULL DEFAULT 1 CHECK(version>=1),
 UNIQUE(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,department_id) REFERENCES medicuria_hr.departments(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,head_staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CHECK(decided_by IS NULL OR decided_by<>proposed_by),
 CHECK(two_person OR (status='APPLIED' AND decided_by IS NULL)),
 CHECK(NOT two_person OR ((status='PROPOSED')=(decided_by IS NULL))),
 CHECK((status='APPLIED')=(applied_at IS NOT NULL)),
 CHECK(status<>'REFUSED' OR length(btrim(COALESCE(decision_note,'')))>0));
CREATE UNIQUE INDEX department_head_one_open ON medicuria_hr.department_head_changes(cell_id,facility_id,department_id) WHERE status='PROPOSED';
CREATE INDEX department_head_latest ON medicuria_hr.department_head_changes(cell_id,facility_id,department_id,applied_at DESC);
CREATE FUNCTION medicuria_hr.protect_department_head_change() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN
  RAISE EXCEPTION 'm24_immutable_record: a head of department change is never deleted' USING ERRCODE='integrity_constraint_violation';
 END IF;
 IF OLD.status<>'PROPOSED' OR NEW.status='PROPOSED' OR NEW.id<>OLD.id OR NEW.cell_id<>OLD.cell_id OR NEW.facility_id<>OLD.facility_id
    OR NEW.department_id<>OLD.department_id OR NEW.head_staff_id<>OLD.head_staff_id OR NEW.two_person<>OLD.two_person
    OR NEW.proposed_by<>OLD.proposed_by OR NEW.proposed_at<>OLD.proposed_at OR NEW.reason IS DISTINCT FROM OLD.reason
    OR NEW.version<>OLD.version+1 THEN
  RAISE EXCEPTION 'm24_immutable_record: a head of department change is only decided once' USING ERRCODE='integrity_constraint_violation';
 END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER department_head_change_protect BEFORE UPDATE OR DELETE ON medicuria_hr.department_head_changes
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_department_head_change();
REVOKE ALL ON FUNCTION medicuria_hr.protect_department_head_change() FROM PUBLIC;
ALTER TABLE medicuria_hr.department_head_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.department_head_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.department_head_changes FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.department_head_changes FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.department_head_changes TO medicuria_hr_runtime;
COMMIT;
