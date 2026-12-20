-- MEDICURIA V740 - M03 emergency intake: the accompanying person (drawing 10-emergency.html, "Accompanying person"). Additive; grants and
-- row policies are R740. One row per emergency triage case (provisional or known patient), written in the same transaction as the case by
-- org.medicuria.triage.EmergencyIntakeService. Append-only: the runtime role gets SELECT + INSERT only. The patient's sex (male or female, or
-- not recorded) is stored on patient_registration_demographics by the existing provisional writer, not here.
CREATE TABLE m03_emergency_intake_companions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 case_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 companion_name text NOT NULL CHECK (companion_name = btrim(companion_name) AND length(companion_name) BETWEEN 1 AND 200),
 relationship text CHECK (relationship IS NULL OR (relationship = btrim(relationship) AND length(relationship) BETWEEN 1 AND 64)),
 phone text CHECK (phone IS NULL OR phone ~ '^\+?[0-9 ]{6,20}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, case_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX m03_emergency_intake_companions_patient_idx ON m03_emergency_intake_companions (tenant_id, patient_id);
ALTER TABLE m03_emergency_intake_companions ENABLE ROW LEVEL SECURITY;
ALTER TABLE m03_emergency_intake_companions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON m03_emergency_intake_companions FROM PUBLIC;
