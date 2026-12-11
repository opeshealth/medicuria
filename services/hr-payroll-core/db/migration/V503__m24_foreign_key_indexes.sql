-- MEDICURIA V503: an index for each foreign key whose referencing columns had none (22 indexes on 14 tables).
-- Without one, every lookup of the child rows of a parent, and every check PostgreSQL makes when a parent row is updated or deleted,
-- reads the whole child table. The 2 indexes of the order, result, admission, encounter, medication, laboratory and billing tables come first.
-- Columns are in the order the foreign key declares them. A key that an index of this file already leads with is not indexed twice.
-- Plain CREATE INDEX IF NOT EXISTS, not CONCURRENTLY: the migration runner applies a file inside one transaction, where CONCURRENTLY is
-- refused. Each build therefore blocks writes (not reads) to its table until this file commits: apply it in a quiet period.
-- No table, column, row, constraint, policy or grant is changed. Safe to apply again.
BEGIN;
CREATE INDEX IF NOT EXISTS fkx_payment_instructions_cell_id_facility_id_run_id ON medicuria_hr.payment_instructions (cell_id, facility_id, run_id);
CREATE INDEX IF NOT EXISTS fkx_payment_instructions_cell_id_facility_id_staff_id ON medicuria_hr.payment_instructions (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_attendance_records_cell_id_facility_id_corrects_id ON medicuria_hr.attendance_records (cell_id, facility_id, corrects_id);
CREATE INDEX IF NOT EXISTS fkx_attendance_records_cell_id_facility_id_staff_id ON medicuria_hr.attendance_records (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_contracts_cell_id_facility_id_position_id ON medicuria_hr.contracts (cell_id, facility_id, position_id);
CREATE INDEX IF NOT EXISTS fkx_coverage_requirements_cell_id_facility_id_template_id ON medicuria_hr.coverage_requirements (cell_id, facility_id, template_id);
CREATE INDEX IF NOT EXISTS fkx_gate_visits_cell_id_facility_id_attendance_id ON medicuria_hr.gate_visits (cell_id, facility_id, attendance_id);
CREATE INDEX IF NOT EXISTS fkx_gate_visits_cell_id_facility_id_staff_id ON medicuria_hr.gate_visits (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_leave_requests_cell_id_facility_id_leave_type_id ON medicuria_hr.leave_requests (cell_id, facility_id, leave_type_id);
CREATE INDEX IF NOT EXISTS fkx_leave_requests_cell_id_facility_id_staff_id ON medicuria_hr.leave_requests (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_outbox_cell_id_facility_id_event_id ON medicuria_hr.outbox (cell_id, facility_id, event_id);
CREATE INDEX IF NOT EXISTS fkx_pay_adjustments_cell_id_facility_id_corrects_run_id ON medicuria_hr.pay_adjustments (cell_id, facility_id, corrects_run_id);
CREATE INDEX IF NOT EXISTS fkx_pay_adjustments_cell_id_facility_id_period_id ON medicuria_hr.pay_adjustments (cell_id, facility_id, period_id);
CREATE INDEX IF NOT EXISTS fkx_pay_adjustments_cell_id_facility_id_staff_id ON medicuria_hr.pay_adjustments (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_payroll_lines_cell_id_facility_id_contract_id ON medicuria_hr.payroll_lines (cell_id, facility_id, contract_id);
CREATE INDEX IF NOT EXISTS fkx_payroll_lines_cell_id_facility_id_staff_id ON medicuria_hr.payroll_lines (cell_id, facility_id, staff_id);
CREATE INDEX IF NOT EXISTS fkx_payroll_runs_cell_id_facility_id_rule_set_id ON medicuria_hr.payroll_runs (cell_id, facility_id, rule_set_id);
CREATE INDEX IF NOT EXISTS fkx_positions_cell_id_facility_id_department_id ON medicuria_hr.positions (cell_id, facility_id, department_id);
CREATE INDEX IF NOT EXISTS fkx_roster_shifts_cell_id_facility_id_roster_id ON medicuria_hr.roster_shifts (cell_id, facility_id, roster_id);
CREATE INDEX IF NOT EXISTS fkx_roster_shifts_cell_id_facility_id_template_id ON medicuria_hr.roster_shifts (cell_id, facility_id, template_id);
CREATE INDEX IF NOT EXISTS fkx_staff_cell_id_facility_id_position_id ON medicuria_hr.staff (cell_id, facility_id, position_id);
CREATE INDEX IF NOT EXISTS fkx_staff_changes_cell_id_facility_id_staff_id ON medicuria_hr.staff_changes (cell_id, facility_id, staff_id);
COMMIT;
