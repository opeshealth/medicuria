-- A cancelled purchase order gives its budget back (owner decision 2026-12-19). The commitment stays as recorded; the release is an
-- append-only row (one per order) and procurement_budgets.released_minor only ever goes up, so what is available is
-- limit - committed + released. FORCE RLS per cell and facility; nothing is edited or deleted.
BEGIN;
ALTER TABLE medicuria_operations.procurement_budgets ADD COLUMN released_minor bigint NOT NULL DEFAULT 0 CHECK(released_minor>=0);
DO $c$
DECLARE c text;
BEGIN
 FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='medicuria_operations.procurement_budgets'::regclass AND contype='c'
   AND pg_get_constraintdef(oid) ~ 'committed_minor <= limit_minor' LOOP
  EXECUTE format('ALTER TABLE medicuria_operations.procurement_budgets DROP CONSTRAINT %I',c);
 END LOOP;
END $c$;
ALTER TABLE medicuria_operations.procurement_budgets ADD CONSTRAINT procurement_budgets_available
 CHECK(released_minor<=committed_minor AND committed_minor-released_minor<=limit_minor);

CREATE OR REPLACE FUNCTION medicuria_operations.m21_budget_monotonic() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.committed_minor<OLD.committed_minor OR NEW.released_minor<OLD.released_minor OR NEW.limit_minor<>OLD.limit_minor
    OR NEW.cost_centre<>OLD.cost_centre OR NEW.currency<>OLD.currency THEN
  RAISE EXCEPTION 'm21_budget_monotonic' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $f$;

CREATE TABLE medicuria_operations.procurement_budget_releases(
 release_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, item_id uuid NOT NULL,
 cost_centre varchar(160) NOT NULL, currency char(3) NOT NULL,
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 form_id uuid NOT NULL,
 released_by uuid NOT NULL,
 released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,item_id) REFERENCES medicuria_operations.procurement_budget_commitments(cell_id,facility_id,item_id),
 FOREIGN KEY(cell_id,facility_id,cost_centre,currency)
  REFERENCES medicuria_operations.procurement_budgets(cell_id,facility_id,cost_centre,currency)
);
CREATE FUNCTION medicuria_operations.m21_budget_release_append_only() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN RAISE EXCEPTION 'm21_budget_release_append_only' USING ERRCODE='42501'; END $f$;
CREATE TRIGGER m21_budget_release_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.procurement_budget_releases
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m21_budget_release_append_only();
REVOKE ALL ON FUNCTION medicuria_operations.m21_budget_release_append_only() FROM PUBLIC;
ALTER TABLE medicuria_operations.procurement_budget_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.procurement_budget_releases FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.procurement_budget_releases FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON medicuria_operations.procurement_budget_releases FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.procurement_budget_releases TO medicuria_operations_runtime;
GRANT UPDATE(released_minor) ON medicuria_operations.procurement_budgets TO medicuria_operations_runtime;
SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
