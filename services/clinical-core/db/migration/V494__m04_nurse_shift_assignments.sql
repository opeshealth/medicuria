-- MEDICURIA V494 - M04/M10 nurse shift assignments: which nurse looks after which beds of a ward during a shift (owner request 2026-12-09,
-- "when a nurse clicks on my patients, they should see the list of patients assigned to them").
-- Until now nothing recorded a nurse's patients: HR rosters hold a department only, and bed assignments name the patient, not the nurse.
-- The ward manager (or a head of department) with nursing_assignment:manage assigns a nurse to a ward for a shift window, either the whole
-- ward (bed_id NULL) or one bed. The patients are never copied here: "my patients" reads the CURRENT occupant of each assigned bed, so a
-- transfer or discharge changes the nurse's list at once and an empty bed shows no patient.
--
-- nurse_shift_assignments: one append-only row per assignment, idempotent by command id. Never updated or deleted.
-- nurse_shift_assignment_ends: an assignment that ends before its shift window does (handover, sickness, reallocation) gets ONE append-only
--   row here, with the reason and the person who ended it. Nothing is ever changed in place, so the history of who looked after which bed stays.
-- A bed must belong to the assignment's ward (composite foreign key). A shift window is at most 24 hours.
-- Additive only. Authority-free like V481 and V482: the runtime policies, grants and outbox scope are in db/runtime-authority/R494.
BEGIN;
-- bed_id is already unique per tenant and facility, so this constraint is satisfied by every existing row; it lets a row name a bed
-- of a given ward through a foreign key.
ALTER TABLE public.ward_beds ADD CONSTRAINT ward_beds_ward_bed_key UNIQUE (tenant_id, facility_id, ward_id, bed_id);

CREATE TABLE public.nurse_shift_assignments (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    assignment_id uuid NOT NULL,
    command_id uuid NOT NULL,
    ward_id uuid NOT NULL,
    bed_id uuid,
    nurse_id uuid NOT NULL,
    shift_start timestamptz NOT NULL,
    shift_end timestamptz NOT NULL,
    assigned_by uuid NOT NULL,
    assigned_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, facility_id, assignment_id),
    UNIQUE (tenant_id, facility_id, command_id),
    FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES public.ward_units(tenant_id, facility_id, ward_id),
    FOREIGN KEY (tenant_id, facility_id, ward_id, bed_id) REFERENCES public.ward_beds(tenant_id, facility_id, ward_id, bed_id),
    CONSTRAINT nurse_shift_assignments_window CHECK (shift_end > shift_start AND shift_end - shift_start <= interval '24 hours')
);
CREATE INDEX nurse_shift_assignments_nurse ON public.nurse_shift_assignments (tenant_id, facility_id, nurse_id, shift_end);
CREATE INDEX nurse_shift_assignments_ward ON public.nurse_shift_assignments (tenant_id, facility_id, ward_id, shift_end);

CREATE TABLE public.nurse_shift_assignment_ends (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    assignment_id uuid NOT NULL,
    command_id uuid NOT NULL,
    reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 3 AND 300),
    ended_by uuid NOT NULL,
    ended_at timestamptz NOT NULL,
    PRIMARY KEY (tenant_id, facility_id, assignment_id),
    UNIQUE (tenant_id, facility_id, command_id),
    FOREIGN KEY (tenant_id, facility_id, assignment_id) REFERENCES public.nurse_shift_assignments(tenant_id, facility_id, assignment_id)
);

ALTER TABLE public.nurse_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nurse_shift_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.nurse_shift_assignment_ends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nurse_shift_assignment_ends FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.nurse_shift_assignments, public.nurse_shift_assignment_ends FROM PUBLIC;

CREATE FUNCTION public.nurse_shift_assignments_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END
$$;
CREATE TRIGGER nurse_shift_assignments_append_only BEFORE UPDATE OR DELETE ON public.nurse_shift_assignments
    FOR EACH ROW EXECUTE FUNCTION public.nurse_shift_assignments_append_only();
CREATE TRIGGER nurse_shift_assignment_ends_append_only BEFORE UPDATE OR DELETE ON public.nurse_shift_assignment_ends
    FOR EACH ROW EXECUTE FUNCTION public.nurse_shift_assignments_append_only();
CREATE TRIGGER nurse_shift_assignments_no_truncate BEFORE TRUNCATE ON public.nurse_shift_assignments
    FOR EACH STATEMENT EXECUTE FUNCTION public.nurse_shift_assignments_append_only();
CREATE TRIGGER nurse_shift_assignment_ends_no_truncate BEFORE TRUNCATE ON public.nurse_shift_assignment_ends
    FOR EACH STATEMENT EXECUTE FUNCTION public.nurse_shift_assignments_append_only();
COMMIT;
