-- SYNQORIA V023 (M21 only, additive): hospital procurement policy as GOVERNED CONFIGURATION.
-- min_quotes is a hospital policy value, not an engineering constant. NULL (or no row at all) means
-- "minimum quotation count not enforced". No default value is shipped. Versions are append-only
-- (SELECT,INSERT for the restricted runtime role); the latest version per cell/facility is in force.
BEGIN;
CREATE TABLE synqoria_operations.procurement_policy(
 policy_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>=1),
 min_quotes integer CHECK(min_quotes IS NULL OR (min_quotes>=1 AND min_quotes<=20)),
 reason varchar(500) NOT NULL CHECK(length(btrim(reason))>0),
 set_by uuid NOT NULL,
 set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,version)
);
ALTER TABLE synqoria_operations.procurement_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE synqoria_operations.procurement_policy FORCE ROW LEVEL SECURITY;
REVOKE ALL ON synqoria_operations.procurement_policy FROM PUBLIC;
CREATE POLICY operations_scoped_m21 ON synqoria_operations.procurement_policy FOR ALL TO synqoria_operations_runtime
 USING (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND
        facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON synqoria_operations.procurement_policy TO synqoria_operations_runtime;
COMMIT;
