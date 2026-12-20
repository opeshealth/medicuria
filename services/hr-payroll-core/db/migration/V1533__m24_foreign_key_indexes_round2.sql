-- MEDICURIA V1533: an index for each foreign key added since the last foreign key index file whose referencing columns had none (9 indexes on 6 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. Columns are in the order the foreign key declares them.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the file is applied inside one transaction. Each build blocks writes (not reads)
-- to its table until it commits: apply it in a quiet period. No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_department_head_changes_cell_id_facility_id_head_staff_id ON medicuria_hr.department_head_changes (cell_id, facility_id, head_staff_id);
CREATE INDEX IF NOT EXISTS fkx_final_settlements_cell_id_facility_id_staff_id ON medicuria_hr.final_settlements (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_onboarding_checklists_cell_id_facility_id_mentor_staff_id ON medicuria_hr.onboarding_checklists (cell_id, facility_id, mentor_staff_id);
CREATE INDEX IF NOT EXISTS fkx_staff_grade_assignments_cell_id_facility_id_staff_id ON medicuria_hr.staff_grade_assignments (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_staff_grade_assignments_cell_id_facility_id_grade_id ON medicuria_hr.staff_grade_assignments (cell_id, facility_id, grade_id);
CREATE INDEX IF NOT EXISTS fkx_staff_grade_assignments_cell_id_facility_id_supersedes_id ON medicuria_hr.staff_grade_assignments (cell_id, facility_id, supersedes_id);
CREATE INDEX IF NOT EXISTS fkx_staff_workspace_choices_cell_id_facility_id_position_id ON medicuria_hr.staff_workspace_choices (cell_id, facility_id, position_id);
CREATE INDEX IF NOT EXISTS fkx_staff_workspace_choices_cell_id_facility_id_shift__6e037688 ON medicuria_hr.staff_workspace_choices (cell_id, facility_id, shift_template_id);
CREATE INDEX IF NOT EXISTS fkx_statutory_declarations_cell_id_facility_id_run_id ON medicuria_hr.statutory_declarations (cell_id, facility_id, run_id);
COMMIT;
