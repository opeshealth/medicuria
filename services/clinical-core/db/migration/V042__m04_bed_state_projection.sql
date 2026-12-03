-- MEDICURIA V042 - M04 bed-authority event consumer read model. Additive only, authority-free (policies/grants in db/runtime-authority/R042).
-- Maintained ONLY by the idempotent inbox consumer from bed.* outbox events: last known state per bed, monotonic in the bed revision, so duplicate or
-- out-of-order deliveries cannot move it backwards. Synthetic-fixture tested only.

CREATE TABLE bed_state_projection (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 bed_id uuid NOT NULL,
 last_event_type text NOT NULL CHECK (last_event_type IN ('bed.assigned','bed.released','bed.out_of_service','bed.in_service')),
 last_revision bigint NOT NULL CHECK (last_revision > 0),
 last_event_id uuid NOT NULL,
 events_applied bigint NOT NULL DEFAULT 1 CHECK (events_applied > 0),
 updated_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, bed_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE bed_state_projection ENABLE ROW LEVEL SECURITY;
ALTER TABLE bed_state_projection FORCE ROW LEVEL SECURITY;
REVOKE ALL ON bed_state_projection FROM PUBLIC;
