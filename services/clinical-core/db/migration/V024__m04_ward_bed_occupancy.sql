-- MEDICURIA V024 - M04 ward, bed and occupancy authority. This is the "external bed authority" that the encounter aggregate
-- (EncounterActions.propose_bed) explicitly lacked: cross-case, atomic, one active occupant per bed and one active bed per encounter,
-- enforced by the database. Additive only. Authority-free like V001-V023 (no GRANT / CREATE POLICY): see db/runtime-authority/R004.
-- Synthetic-fixture tested only; no hospital acceptance is implied.

CREATE TABLE ward_units (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 ward_id uuid NOT NULL,
 ward_code text NOT NULL CHECK (ward_code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
 ward_name text NOT NULL CHECK (length(btrim(ward_name)) BETWEEN 1 AND 120),
 status text NOT NULL CHECK (status IN ('ACTIVE','CLOSED')),
 revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
 created_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, ward_id),
 UNIQUE (tenant_id, facility_id, ward_code),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE ward_beds (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 bed_id uuid NOT NULL,
 ward_id uuid NOT NULL,
 bed_code text NOT NULL CHECK (bed_code ~ '^[A-Z0-9][A-Z0-9_-]{0,31}$'),
 status text NOT NULL CHECK (status IN ('IN_SERVICE','OUT_OF_SERVICE')),
 revision bigint NOT NULL DEFAULT 1 CHECK (revision > 0),
 created_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, bed_id),
 UNIQUE (tenant_id, facility_id, ward_id, bed_code),
 FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id)
);
-- Occupancy ledger: a row per stay in a bed. Rows are never deleted; release only sets the release columns.
CREATE TABLE bed_assignments (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 assignment_id uuid NOT NULL,
 command_id uuid NOT NULL,
 bed_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 assigned_at timestamptz NOT NULL,
 assigned_by uuid NOT NULL,
 release_command_id uuid,
 released_at timestamptz,
 released_by uuid,
 release_reason text,
 PRIMARY KEY (tenant_id, facility_id, assignment_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, release_command_id),
 FOREIGN KEY (tenant_id, facility_id, bed_id) REFERENCES ward_beds(tenant_id, facility_id, bed_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((released_at IS NULL) = (released_by IS NULL AND release_reason IS NULL AND release_command_id IS NULL)),
 CHECK (release_reason IS NULL OR release_reason IN ('DISCHARGED','TRANSFERRED','BED_CHANGE','ASSIGNED_IN_ERROR','DECEASED','BED_OUT_OF_SERVICE')),
 CHECK (released_at IS NULL OR released_at >= assigned_at)
);
-- The two safety invariants, enforced by the database whatever the caller does:
CREATE UNIQUE INDEX bed_one_active_occupant ON bed_assignments(tenant_id, facility_id, bed_id) WHERE released_at IS NULL;
CREATE UNIQUE INDEX encounter_one_active_bed ON bed_assignments(tenant_id, facility_id, encounter_id) WHERE released_at IS NULL;
CREATE INDEX bed_assignments_patient_idx ON bed_assignments(tenant_id, patient_id, assigned_at);

ALTER TABLE ward_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_units FORCE ROW LEVEL SECURITY;
ALTER TABLE ward_beds ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_beds FORCE ROW LEVEL SECURITY;
ALTER TABLE bed_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE bed_assignments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ward_units, ward_beds, bed_assignments FROM PUBLIC;

-- Immutable ledger guard: only the release columns may change, once; identity of the stay is fixed.
CREATE FUNCTION bed_assignments_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN
  RAISE EXCEPTION 'bed assignments are never deleted' USING ERRCODE = '23514';
 END IF;
 IF OLD.released_at IS NOT NULL THEN
  RAISE EXCEPTION 'a released assignment is final' USING ERRCODE = '23514';
 END IF;
 IF NEW.tenant_id <> OLD.tenant_id OR NEW.facility_id <> OLD.facility_id OR NEW.assignment_id <> OLD.assignment_id OR NEW.command_id <> OLD.command_id
    OR NEW.bed_id <> OLD.bed_id OR NEW.encounter_id <> OLD.encounter_id OR NEW.patient_id <> OLD.patient_id
    OR NEW.assigned_at <> OLD.assigned_at OR NEW.assigned_by <> OLD.assigned_by THEN
  RAISE EXCEPTION 'assignment identity is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER bed_assignments_guard BEFORE UPDATE OR DELETE ON bed_assignments FOR EACH ROW EXECUTE FUNCTION bed_assignments_guard();
