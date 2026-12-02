-- MEDICURIA V036 - M03 emergency intake with a PROVISIONAL M01 identity: one link row per composed intake command.
-- Additive only. Authority-free (no GRANT / CREATE POLICY): the runtime policy and grants live in db/runtime-authority/R037.
-- The row is (a) the idempotency claim of the composed command, (b) the durable, queryable flag that the patient was created through
-- emergency intake and must be reconciled by the existing M01 verify / merge flow (V023, maker-checker), and (c) the link patient <-> triage case.
-- It carries no demographics and no clinical content. Immutable: the runtime role gets SELECT + INSERT only.
-- Synthetic-fixture tested only; no clinical, legal or hospital approval is implied.
CREATE TABLE m03_emergency_intakes (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 case_id uuid NOT NULL,
 arrival_mode text NOT NULL CHECK (arrival_mode ~ '^[A-Z][A-Z0-9_]{2,31}$'),
 request_fingerprint bytea NOT NULL CHECK (octet_length(request_fingerprint) = 32),
 registered_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, patient_id),
 UNIQUE (tenant_id, facility_id, case_id),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id)
);
ALTER TABLE m03_emergency_intakes ENABLE ROW LEVEL SECURITY;
ALTER TABLE m03_emergency_intakes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON m03_emergency_intakes FROM PUBLIC;
