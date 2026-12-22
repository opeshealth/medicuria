-- MEDICURIA M24 V1543: nobody decides their own attendance, leave or overtime (22 December 2026).
-- V1536 made this rule for pay records. The same rule now holds for the hours, the leave and the overtime that lead to pay: the person who
-- decides may not be the staff member the record is about, also when a colleague entered it. This is a safety rule, never a hospital setting.
-- Additive: three triggers on the function of V1536. No table, column, row, policy or grant is changed; decisions already made stay as they are.
BEGIN;
CREATE TRIGGER leave_requests_decider_not_subject BEFORE UPDATE ON medicuria_hr.leave_requests
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('decided_by');
CREATE TRIGGER attendance_records_decider_not_subject BEFORE UPDATE ON medicuria_hr.attendance_records
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('decided_by');
CREATE TRIGGER roster_shifts_authoriser_not_subject BEFORE UPDATE ON medicuria_hr.roster_shifts
 FOR EACH ROW EXECUTE FUNCTION medicuria_hr.refuse_decider_is_subject('overtime_authorized_by');
COMMIT;
