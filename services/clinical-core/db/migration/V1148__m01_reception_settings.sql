-- MEDICURIA V1148: facility settings for the reception desk (M01-S01): the blocks, floors and departments a check-in point can be placed in,
-- and the language chosen first on the registration form. Edited by an administrator; each change is a new version with its author, time and
-- reason, so the table is its own audit trail and the highest version applies at once. Without a row the registered defaults
-- (registers/facility-settings.d/reception.json, mirrored in ReceptionSettings.DEFAULT) apply. Lists hold one entry per line: code|English|French.
-- The length bounds are safety ceilings, not hospital choices.
BEGIN;
CREATE TABLE patient_reception_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 point_blocks text NOT NULL CHECK (length(point_blocks) BETWEEN 5 AND 4000),
 point_floors text NOT NULL CHECK (length(point_floors) BETWEEN 5 AND 4000),
 point_departments text NOT NULL CHECK (length(point_departments) BETWEEN 5 AND 4000),
 default_registration_language text NOT NULL CHECK (default_registration_language IN ('fr','en')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
-- Versions are only ever added (same guard function as the identity proof settings, V172).
CREATE TRIGGER patient_reception_settings_append_only BEFORE UPDATE OR DELETE ON patient_reception_settings FOR EACH ROW EXECUTE FUNCTION patient_identity_append_only();
ALTER TABLE patient_reception_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_reception_settings FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_reception_settings FROM PUBLIC;
-- The new table is covered by the M39 cell write fence (V145).
SELECT public.m39_attach_cell_write_fence();
COMMIT;
