-- MEDICURIA V700 - M04 ward fluid balance (intake and output chart) behind the inpatient record's Fluids tab.
-- One row per measured intake or output of a stay that holds a bed. Append-only: a wrong entry is never edited or deleted; a new row with
-- corrects_entry_id marks it entered in error (who, when, why). The table is its own audit trail (author, time, command id), as V660.
-- Volume bounds 1-20000 mL per entry are a data-integrity limit, not a hospital choice (the form keeps 1-5000 per entry).
CREATE TABLE adt_fluid_balance_entries (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 entry_id uuid NOT NULL,
 command_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 direction text NOT NULL CHECK (direction IN ('IN','OUT','ERROR')),
 description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 120),
 volume_ml integer CHECK (volume_ml BETWEEN 1 AND 20000),
 measured_at timestamptz NOT NULL,
 corrects_entry_id uuid,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, entry_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, facility_id, corrects_entry_id) REFERENCES adt_fluid_balance_entries(tenant_id, facility_id, entry_id),
 CHECK ((direction='ERROR') = (corrects_entry_id IS NOT NULL)),
 CHECK ((direction='ERROR') = (volume_ml IS NULL))
);
CREATE UNIQUE INDEX adt_fluid_balance_one_correction ON adt_fluid_balance_entries(tenant_id, facility_id, corrects_entry_id) WHERE corrects_entry_id IS NOT NULL;
CREATE INDEX adt_fluid_balance_by_stay ON adt_fluid_balance_entries(tenant_id, facility_id, encounter_id, measured_at DESC);
CREATE FUNCTION adt_fluid_balance_entries_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'fluid balance entries are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER adt_fluid_balance_entries_guard BEFORE INSERT OR UPDATE OR DELETE ON adt_fluid_balance_entries FOR EACH ROW EXECUTE FUNCTION adt_fluid_balance_entries_guard();
ALTER TABLE adt_fluid_balance_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE adt_fluid_balance_entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON adt_fluid_balance_entries FROM PUBLIC;
REVOKE ALL ON FUNCTION adt_fluid_balance_entries_guard() FROM PUBLIC;

DO $fence$ BEGIN
 IF to_regprocedure('public.m39_attach_cell_write_fence()') IS NOT NULL THEN
  PERFORM public.m39_attach_cell_write_fence();
 END IF;
END $fence$;
