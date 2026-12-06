-- MEDICURIA V421 - consultation points, the staff assigned to them and the queue of patients waiting at each point. Additive and authority-free; see R421.
-- A point is hospital configuration (nothing ships). The QR token identifies the point only: it names no patient and grants no access.
-- A queue entry holds references and the recorded priority code, never a name or clinical narrative.
CREATE TABLE consultation_points (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 point_id uuid NOT NULL,
 command_id uuid NOT NULL,
 code text NOT NULL CHECK (code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
 name_en text NOT NULL CHECK (length(btrim(name_en)) BETWEEN 1 AND 80 AND name_en !~ '[[:cntrl:]<>]'),
 name_fr text NOT NULL CHECK (length(btrim(name_fr)) BETWEEN 1 AND 80 AND name_fr !~ '[[:cntrl:]<>]'),
 department text NOT NULL DEFAULT '' CHECK (length(department) <= 80 AND department !~ '[[:cntrl:]<>]'),
 active boolean NOT NULL DEFAULT true,
 qr_token text NOT NULL CHECK (qr_token ~ '^[A-Za-z0-9_-]{43}$'),
 revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, point_id),
 UNIQUE (tenant_id, facility_id, code),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (qr_token),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE consultation_point_staff (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 assignment_id uuid NOT NULL,
 point_id uuid NOT NULL,
 staff_id uuid NOT NULL,
 staff_role text NOT NULL CHECK (staff_role IN ('DOCTOR','NURSE','TRIAGE_OFFICER')),
 display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 200 AND display_name !~ '[[:cntrl:]<>]'),
 assigned_by uuid NOT NULL,
 assigned_at timestamptz NOT NULL,
 removed_by uuid,
 removed_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, assignment_id),
 FOREIGN KEY (tenant_id, facility_id, point_id) REFERENCES consultation_points(tenant_id, facility_id, point_id),
 CHECK ((removed_by IS NULL) = (removed_at IS NULL))
);
CREATE UNIQUE INDEX consultation_point_staff_live ON consultation_point_staff (tenant_id, facility_id, point_id, staff_id, staff_role) WHERE removed_at IS NULL;
CREATE TABLE consultation_queue_entries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 entry_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 point_id uuid NOT NULL,
 source text NOT NULL CHECK (source IN ('SCAN','TRIAGE','REGISTRATION')),
 state text NOT NULL DEFAULT 'WAITING' CHECK (state IN ('WAITING','CALLED','IN_CONSULTATION','COMPLETED','REMOVED')),
 triage_case_id uuid,
 encounter_id uuid,
 priority_code text CHECK (priority_code IS NULL OR length(priority_code) BETWEEN 1 AND 64),
 emergency boolean NOT NULL DEFAULT false,
 payment_state text CHECK (payment_state IS NULL OR payment_state ~ '^[A-Z_]{2,40}$'),
 revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
 queued_at timestamptz NOT NULL,
 called_at timestamptz,
 started_at timestamptz,
 ended_at timestamptz,
 end_reason text CHECK (end_reason IS NULL OR (length(btrim(end_reason)) BETWEEN 1 AND 200 AND end_reason !~ '[[:cntrl:]<>]')),
 created_by uuid NOT NULL,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, entry_id),
 FOREIGN KEY (tenant_id, facility_id, point_id) REFERENCES consultation_points(tenant_id, facility_id, point_id),
 CHECK ((state IN ('COMPLETED','REMOVED')) = (ended_at IS NOT NULL))
);
-- One live entry per patient per point.
CREATE UNIQUE INDEX consultation_queue_live ON consultation_queue_entries (tenant_id, facility_id, patient_id, point_id) WHERE state IN ('WAITING','CALLED','IN_CONSULTATION');
CREATE INDEX consultation_queue_point ON consultation_queue_entries (tenant_id, facility_id, point_id, queued_at) WHERE state IN ('WAITING','CALLED','IN_CONSULTATION');
CREATE TABLE consultation_audit (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 audit_id uuid NOT NULL,
 subject_id uuid NOT NULL,
 patient_id uuid,
 action text NOT NULL CHECK (action ~ '^[a-z][a-z_.]{2,60}$'),
 actor_id uuid NOT NULL,
 reason text,
 occurred_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, audit_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE FUNCTION consultation_audit_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'consultation audit is append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER consultation_audit_guard BEFORE UPDATE OR DELETE ON consultation_audit FOR EACH ROW EXECUTE FUNCTION consultation_audit_guard();
ALTER TABLE consultation_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_points FORCE ROW LEVEL SECURITY;
ALTER TABLE consultation_point_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_point_staff FORCE ROW LEVEL SECURITY;
ALTER TABLE consultation_queue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_queue_entries FORCE ROW LEVEL SECURITY;
ALTER TABLE consultation_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_audit FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_points, consultation_point_staff, consultation_queue_entries, consultation_audit FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
