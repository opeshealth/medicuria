-- MEDICURIA V043 - M04-S01 encounter worklist index. Additive only, authority-free (policies/grants in db/runtime-authority/R043).
-- Identifiers, a closed lifecycle enum and timestamps ONLY: no free text and no encounter type, department, clinician, reason, location, note or observation.
-- Those stay in the encrypted case aggregate. Written in the same transaction as the case row. Design: docs/program/mega600/M04_ENCOUNTER_WORKLIST_INDEX_DESIGN_2026-11-09.md.

CREATE TABLE encounter_worklist_index (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 stage text NOT NULL CHECK (stage IN ('PLANNED','ACTIVE','DISCHARGE_PLANNED','DISCHARGED')),
 revision bigint NOT NULL CHECK (revision >= 0),
 started_at timestamptz,
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, encounter_id),
 FOREIGN KEY (tenant_id, facility_id, patient_id, encounter_id) REFERENCES medicuria_longitudinal_cases_quarantine (tenant_id, facility_id, patient_id, encounter_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index (tenant_id, patient_id)
);
CREATE INDEX encounter_worklist_index_listing ON encounter_worklist_index (tenant_id, facility_id, stage, encounter_id);
ALTER TABLE encounter_worklist_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE encounter_worklist_index FORCE ROW LEVEL SECURITY;
