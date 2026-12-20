-- M24 V738 (additive): "Choose where you are working" (22-account-recovery-and-role.html, role screen). A signed-in member of staff
-- records the facility, job and shift they are working in. Only their own facility (from the verified token), their own position
-- and a shift template of that facility can be chosen (checked in Java and by the foreign keys here). Each choice is a new row:
-- nothing is edited or deleted, so the history of who worked where is kept. Apply after V737.
BEGIN;
CREATE TABLE medicuria_hr.staff_workspace_choices(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 staff_id uuid NOT NULL, position_id uuid NOT NULL, shift_template_id uuid NOT NULL,
 chosen_by uuid NOT NULL, chosen_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,position_id) REFERENCES medicuria_hr.positions(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,shift_template_id) REFERENCES medicuria_hr.shift_templates(cell_id,facility_id,id));
CREATE INDEX staff_workspace_choices_latest ON medicuria_hr.staff_workspace_choices(cell_id,facility_id,staff_id,chosen_at DESC);
CREATE FUNCTION medicuria_hr.protect_workspace_choice() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 RAISE EXCEPTION 'm24_immutable_record: a workspace choice is never changed or deleted; choose again' USING ERRCODE='integrity_constraint_violation';
END $t$;
CREATE TRIGGER workspace_choice_protect BEFORE UPDATE OR DELETE ON medicuria_hr.staff_workspace_choices
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_workspace_choice();
REVOKE ALL ON FUNCTION medicuria_hr.protect_workspace_choice() FROM PUBLIC;
ALTER TABLE medicuria_hr.staff_workspace_choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.staff_workspace_choices FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.staff_workspace_choices FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.staff_workspace_choices FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_hr.staff_workspace_choices TO medicuria_hr_runtime;
COMMIT;
