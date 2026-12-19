-- MEDICURIA V841 - M03 emergency arrivals of patients already on file (intakeKind=EMERGENCY_KNOWN, drawing 10-emergency.html "New arrival >
-- Known patient", Reports "Arrivals by mode"). V036 m03_emergency_intakes holds only first registrations (one per patient, home facility), so
-- known-patient arrivals were missing from the emergency statistics. One append-only row per known-patient emergency case, written in the same
-- transaction as the triage case, its audit and outbox (org.medicuria.triage.EmergencyIntakeService.intakeKnown). Grants and policies: R841.
CREATE TABLE m03_emergency_known_arrivals (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 case_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 arrival_mode text NOT NULL CHECK (arrival_mode ~ '^[A-Z][A-Z0-9_]{2,31}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, case_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX m03_emergency_known_arrivals_time_idx ON m03_emergency_known_arrivals (tenant_id, facility_id, recorded_at);
ALTER TABLE m03_emergency_known_arrivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE m03_emergency_known_arrivals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON m03_emergency_known_arrivals FROM PUBLIC;
CREATE FUNCTION m03_emergency_known_arrival_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'emergency known arrivals are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER m03_emergency_known_arrivals_guard BEFORE INSERT OR UPDATE OR DELETE ON m03_emergency_known_arrivals
 FOR EACH ROW EXECUTE FUNCTION m03_emergency_known_arrival_guard();
REVOKE ALL ON FUNCTION m03_emergency_known_arrival_guard() FROM PUBLIC;
