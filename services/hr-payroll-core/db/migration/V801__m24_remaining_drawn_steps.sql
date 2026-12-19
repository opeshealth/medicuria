-- M24 V801 (additive): the remaining drawn HR steps of 9-hr.html.
--  * onboarding_checklists: the drawn checklist (identity card, diploma, medical, badge, induction, mentor, start date);
--    DOCS -> READY by HR, READY -> DOCS (back), READY -> DONE confirmed by a different person (maker-checker bound here too).
--  * roster_swap_requests: the colleague's own acceptance (the drawn COLLEAGUE step), recorded by the colleague.
--  * roster_shifts: overtime marked worked, then marked paid; each by a person, never the one who authorised it.
--  * pay_advances: the advance paid out to the person (APPROVED -> RECOVERING), by someone other than the requester.
-- Nothing is deleted; every write is audited by the service in the same transaction. Apply after V800.
BEGIN;
CREATE TABLE medicuria_hr.onboarding_checklists(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, staff_id uuid NOT NULL,
 start_date date NOT NULL, mentor_staff_id uuid,
 identity_card boolean NOT NULL DEFAULT false, diploma boolean NOT NULL DEFAULT false, medical boolean NOT NULL DEFAULT false,
 badge boolean NOT NULL DEFAULT false, induction boolean NOT NULL DEFAULT false,
 status varchar(5) NOT NULL CHECK(status IN ('DOCS','READY','DONE')),
 prepared_by uuid NOT NULL, confirmed_by uuid, confirmed_at timestamptz,
 version bigint NOT NULL CHECK(version>=1), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,staff_id),
 FOREIGN KEY(cell_id,facility_id,staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 FOREIGN KEY(cell_id,facility_id,mentor_staff_id) REFERENCES medicuria_hr.staff(cell_id,facility_id,id),
 CONSTRAINT onboarding_confirm_independent CHECK(confirmed_by IS NULL OR confirmed_by<>prepared_by),
 CONSTRAINT onboarding_done_confirmed CHECK((status='DONE')=(confirmed_by IS NOT NULL)),
 CONSTRAINT onboarding_ready_complete CHECK(status='DOCS' OR (identity_card AND diploma AND medical AND badge AND induction)));
CREATE FUNCTION medicuria_hr.protect_onboarding() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'm24_immutable_record: checklists are never deleted' USING ERRCODE='integrity_constraint_violation'; END IF;
 IF OLD.status='DONE' THEN RAISE EXCEPTION 'm24_immutable_record: a confirmed checklist is final' USING ERRCODE='integrity_constraint_violation'; END IF;
 RETURN NEW;
END $t$;
CREATE TRIGGER onboarding_protect BEFORE UPDATE OR DELETE ON medicuria_hr.onboarding_checklists FOR EACH ROW EXECUTE FUNCTION medicuria_hr.protect_onboarding();
REVOKE ALL ON FUNCTION medicuria_hr.protect_onboarding() FROM PUBLIC;
ALTER TABLE medicuria_hr.onboarding_checklists ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_hr.onboarding_checklists FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_hr.onboarding_checklists FROM PUBLIC;
CREATE POLICY hr_scoped_access ON medicuria_hr.onboarding_checklists FOR ALL TO medicuria_hr_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE ON medicuria_hr.onboarding_checklists TO medicuria_hr_runtime;

ALTER TABLE medicuria_hr.roster_swap_requests ADD COLUMN colleague_accepted_at timestamptz, ADD COLUMN colleague_accepted_by uuid;
ALTER TABLE medicuria_hr.roster_shifts
 ADD COLUMN overtime_worked_at timestamptz, ADD COLUMN overtime_worked_by uuid,
 ADD COLUMN overtime_paid_at timestamptz, ADD COLUMN overtime_paid_by uuid,
 ADD CONSTRAINT overtime_worked_needs_authorisation CHECK(overtime_worked_at IS NULL OR overtime_authorized_at IS NOT NULL),
 ADD CONSTRAINT overtime_paid_needs_worked CHECK(overtime_paid_at IS NULL OR overtime_worked_at IS NOT NULL),
 ADD CONSTRAINT overtime_paid_independent CHECK(overtime_paid_by IS NULL OR overtime_paid_by<>overtime_authorized_by);
ALTER TABLE medicuria_hr.pay_advances ADD COLUMN paid_out_at timestamptz, ADD COLUMN paid_out_by uuid, ADD COLUMN paid_out_ref varchar(120),
 ADD CONSTRAINT advance_paid_out_independent CHECK(paid_out_by IS NULL OR paid_out_by<>requested_by);
COMMIT;
