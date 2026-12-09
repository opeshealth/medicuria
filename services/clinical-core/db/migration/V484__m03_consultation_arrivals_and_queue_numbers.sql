-- MEDICURIA V484 - patient arrivals at consultation points: the daily queue number, self-registration through the point's QR code and manual
-- registration by the gate or triage staff. Additive and authority-free; see R484. Extends V421 (points, queue, audit) and never replaces it.
-- An arrival is a ticket: the point, the day's number, how it was recorded and, once identity is confirmed, the M01 patient id. A self-registered
-- arrival holds only what the person typed (name, optional phone, answers to the facility's own questions) until staff confirm the identity.
-- The intake questions are hospital configuration managed by the administrator. Nothing ships: the set starts empty and no clinical question is seeded.
CREATE TABLE consultation_intake_questions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 question_id uuid NOT NULL,
 command_id uuid NOT NULL,
 point_id uuid,
 position integer NOT NULL CHECK (position BETWEEN 1 AND 99),
 prompt_en text NOT NULL CHECK (length(btrim(prompt_en)) BETWEEN 1 AND 200 AND prompt_en !~ '[[:cntrl:]<>]'),
 prompt_fr text NOT NULL CHECK (length(btrim(prompt_fr)) BETWEEN 1 AND 200 AND prompt_fr !~ '[[:cntrl:]<>]'),
 answer_kind text NOT NULL CHECK (answer_kind IN ('TEXT','YES_NO','CHOICE')),
 choices jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(choices)='array' AND jsonb_array_length(choices)<=12 AND length(choices::text)<=4000),
 required boolean NOT NULL DEFAULT false,
 active boolean NOT NULL DEFAULT true,
 revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, question_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, point_id) REFERENCES consultation_points(tenant_id, facility_id, point_id),
 CHECK ((answer_kind = 'CHOICE') = (jsonb_array_length(choices) > 0))
);
-- One counter row per facility and service day: numbers restart at 1 each day and are never reused within the day.
CREATE TABLE consultation_arrival_counters (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 service_day date NOT NULL,
 last_number integer NOT NULL CHECK (last_number BETWEEN 0 AND 99999),
 PRIMARY KEY (tenant_id, facility_id, service_day),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE TABLE consultation_arrivals (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 arrival_id uuid NOT NULL,
 command_id uuid NOT NULL,
 point_id uuid NOT NULL,
 service_day date NOT NULL,
 queue_number integer NOT NULL CHECK (queue_number BETWEEN 1 AND 99999),
 channel text NOT NULL CHECK (channel IN ('SELF','GATE','TRIAGE')),
 patient_id uuid,
 declared_name text CHECK (declared_name IS NULL OR (length(btrim(declared_name)) BETWEEN 1 AND 200 AND declared_name !~ '[[:cntrl:]<>]')),
 declared_phone text CHECK (declared_phone IS NULL OR declared_phone ~ '^\+?[0-9 ]{6,20}$'),
 language text NOT NULL DEFAULT 'en' CHECK (language IN ('en','fr')),
 answers jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(answers)='array' AND length(answers::text)<=6000),
 state text NOT NULL CHECK (state IN ('AWAITING_IDENTITY','REGISTERED','CANCELLED')),
 admission text CHECK (admission IS NULL OR admission ~ '^[A-Z_]{2,40}$'),
 entry_id uuid,
 revision integer NOT NULL DEFAULT 1 CHECK (revision >= 1),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 updated_by uuid NOT NULL,
 updated_at timestamptz NOT NULL,
 cancel_reason text CHECK (cancel_reason IS NULL OR (length(btrim(cancel_reason)) BETWEEN 1 AND 200 AND cancel_reason !~ '[[:cntrl:]<>]')),
 PRIMARY KEY (tenant_id, facility_id, arrival_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, service_day, queue_number),
 FOREIGN KEY (tenant_id, facility_id, point_id) REFERENCES consultation_points(tenant_id, facility_id, point_id),
 CHECK (patient_id IS NOT NULL OR declared_name IS NOT NULL),
 CHECK ((state = 'AWAITING_IDENTITY') = (patient_id IS NULL) OR state = 'CANCELLED'),
 CHECK ((state = 'CANCELLED') = (cancel_reason IS NOT NULL))
);
CREATE INDEX consultation_arrivals_day ON consultation_arrivals (tenant_id, facility_id, service_day, queue_number);
CREATE INDEX consultation_arrivals_patient ON consultation_arrivals (tenant_id, facility_id, patient_id, point_id, recorded_at) WHERE patient_id IS NOT NULL;
ALTER TABLE consultation_intake_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_intake_questions FORCE ROW LEVEL SECURITY;
ALTER TABLE consultation_arrival_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_arrival_counters FORCE ROW LEVEL SECURITY;
ALTER TABLE consultation_arrivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE consultation_arrivals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON consultation_intake_questions, consultation_arrival_counters, consultation_arrivals FROM PUBLIC;
DO $fence$
BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END
$fence$;
