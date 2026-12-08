-- MEDICURIA V481 - M04 ward rounds and bed status markers (audit findings PA-02 and PA-09). The bed board already had a rounds panel and a
-- bed marker control, and the web proxy mapped both, but no server stored them, so rounds and markers were lost. Authority-free like V024
-- and V454: the runtime policies and grants are in db/runtime-authority/R481.
--
-- ward_rounds: one append-only row per round recorded at a bed. The patient and encounter are copied from the bed's ACTIVE assignment
-- inside the same transaction (never taken from the browser). Idempotent by command id. The NEWS2 and pain values are what the clinician
-- read at the bedside; the observation module (M06) stays the owner of observation sets and their scoring.
-- ward_bed_markers: append-only history of a bed's housekeeping and placement markers (cleaning state, isolation, cohort, acuity band,
-- expected discharge date). The current markers are the highest revision; a concurrent change fails on the primary key (optimistic
-- concurrency), and every revision records who made it. Additive only; synthetic-fixture scope, no hospital acceptance implied.
BEGIN;
CREATE TABLE public.ward_rounds (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    round_id uuid NOT NULL,
    command_id uuid NOT NULL,
    ward_id uuid NOT NULL,
    bed_id uuid NOT NULL,
    assignment_id uuid NOT NULL,
    patient_id uuid NOT NULL,
    encounter_id uuid NOT NULL,
    round_type text NOT NULL CHECK (round_type IN ('NURSING_HOURLY','SHIFT_SAFETY','PHYSICIAN_ROUND','MULTIDISCIPLINARY')),
    check_pain boolean NOT NULL,
    check_position boolean NOT NULL,
    check_toileting boolean NOT NULL,
    check_possessions boolean NOT NULL,
    check_iv_site boolean NOT NULL,
    check_skin_falls boolean NOT NULL,
    pain_score smallint CHECK (pain_score BETWEEN 0 AND 10),
    news2_score smallint CHECK (news2_score BETWEEN 0 AND 20),
    escalation_needed boolean NOT NULL,
    note text NOT NULL DEFAULT '' CHECK (length(note) <= 1000),
    recorded_at timestamptz NOT NULL,
    recorded_by uuid NOT NULL,
    PRIMARY KEY (tenant_id, facility_id, round_id),
    UNIQUE (tenant_id, facility_id, command_id),
    FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id),
    FOREIGN KEY (tenant_id, facility_id, bed_id) REFERENCES ward_beds(tenant_id, facility_id, bed_id),
    FOREIGN KEY (tenant_id, facility_id, assignment_id) REFERENCES bed_assignments(tenant_id, facility_id, assignment_id),
    -- A round with a failed check, severe pain or a raised score must carry a note (the panel asks for it; the database insists).
    CHECK (length(btrim(note)) >= 5 OR (check_pain AND check_position AND check_toileting AND check_possessions AND check_iv_site AND check_skin_falls
           AND coalesce(pain_score,0) < 7 AND coalesce(news2_score,0) < 5))
);
CREATE INDEX ward_rounds_ward_recent ON public.ward_rounds(tenant_id, facility_id, ward_id, recorded_at DESC);
CREATE INDEX ward_rounds_bed_recent ON public.ward_rounds(tenant_id, facility_id, bed_id, recorded_at DESC);

CREATE TABLE public.ward_bed_markers (
    tenant_id uuid NOT NULL,
    facility_id uuid NOT NULL,
    bed_id uuid NOT NULL,
    revision bigint NOT NULL CHECK (revision > 0),
    cleaning text NOT NULL CHECK (cleaning IN ('CLEAN','DIRTY','IN_PROGRESS')),
    isolation text NOT NULL CHECK (isolation IN ('NONE','CONTACT','DROPLET','AIRBORNE')),
    cohort text NOT NULL CHECK (cohort IN ('ANY','F','M')),
    acuity text NOT NULL CHECK (acuity IN ('STANDARD','HIGH','CRITICAL')),
    expected_discharge date,
    changed_at timestamptz NOT NULL,
    changed_by uuid NOT NULL,
    PRIMARY KEY (tenant_id, facility_id, bed_id, revision),
    FOREIGN KEY (tenant_id, facility_id, bed_id) REFERENCES ward_beds(tenant_id, facility_id, bed_id)
);

ALTER TABLE public.ward_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ward_rounds FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ward_bed_markers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ward_bed_markers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.ward_rounds, public.ward_bed_markers FROM PUBLIC;

CREATE FUNCTION public.ward_board_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER ward_rounds_append_only BEFORE UPDATE OR DELETE ON public.ward_rounds
    FOR EACH ROW EXECUTE FUNCTION public.ward_board_append_only();
CREATE TRIGGER ward_bed_markers_append_only BEFORE UPDATE OR DELETE ON public.ward_bed_markers
    FOR EACH ROW EXECUTE FUNCTION public.ward_board_append_only();
COMMIT;
