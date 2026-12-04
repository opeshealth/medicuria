-- MEDICURIA M28 programme indicator projection (MAL-F-P01, UHC-F-P12, FIN-F-P13).
-- Values are computed from ACTIVE programme indicator definitions (medicuria_programmes.indicator_definitions, two-person approved, shipped empty) over
-- records that already exist: the surveillance case kernel and reports, coverage requests, remittance lines and the M19 expenditure feed. M28 reads
-- them through the column grants of programmes V010 and never writes them. Each computation is kept: a newer one for the same definition, period and
-- currency is read instead, the older ones stay as history. Unknown is never zero: a suppressed or empty row carries no number.
BEGIN;
CREATE TABLE medicuria_analytics.programme_indicator_values(
 id uuid PRIMARY KEY, cell_id uuid NOT NULL, facility_id uuid NOT NULL, computation_id uuid NOT NULL,
 definition_id uuid NOT NULL, definition_version bigint NOT NULL CHECK(definition_version>=1), definition_hash char(64) NOT NULL CHECK(definition_hash ~ '^[0-9a-f]{64}$'),
 page_id varchar(10) NOT NULL CHECK(page_id IN('MAL-F-P01','UHC-F-P12','FIN-F-P13')), indicator_key varchar(64) NOT NULL, revision int NOT NULL CHECK(revision>=1),
 domain varchar(10) NOT NULL CHECK(domain IN('OPERATIONS','CLINICAL','FINANCIAL')), unit varchar(8) NOT NULL CHECK(unit IN('COUNT','PERCENT','AMOUNT')),
 period_start date NOT NULL, period_end date NOT NULL, currency char(3) CHECK(currency IS NULL OR currency ~ '^[A-Z]{3}$'),
 state varchar(10) NOT NULL CHECK(state IN('OK','SUPPRESSED','NO_DATA','INCOMPLETE')),
 numerator numeric(24,4), denominator numeric(24,4), value numeric(24,6),
 min_cell_applied int NOT NULL CHECK(min_cell_applied>=1), threshold_source varchar(16) NOT NULL CHECK(threshold_source IN('APPROVED_POLICY','LEGACY_DEFAULT')),
 gaps text[] NOT NULL DEFAULT '{}' CHECK(cardinality(gaps)<=20), source_watermark timestamptz,
 computed_by uuid NOT NULL, computed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,id), CHECK(period_end>=period_start),
 CONSTRAINT programme_no_fabricated_numbers CHECK((state IN('SUPPRESSED','NO_DATA') AND numerator IS NULL AND denominator IS NULL AND value IS NULL)
   OR (state IN('OK','INCOMPLETE') AND numerator IS NOT NULL AND value IS NOT NULL)),
 CHECK((unit='PERCENT')=(denominator IS NOT NULL) OR state IN('SUPPRESSED','NO_DATA')),
 CHECK(state NOT IN('NO_DATA','INCOMPLETE') OR cardinality(gaps)>0));
CREATE INDEX programme_indicator_values_read ON medicuria_analytics.programme_indicator_values(cell_id,facility_id,page_id,definition_id,period_start,period_end,computed_at DESC);

CREATE FUNCTION medicuria_analytics.programme_indicator_values_immutable() RETURNS trigger LANGUAGE plpgsql AS $t$
BEGIN RAISE EXCEPTION 'programme indicator values are append-only' USING ERRCODE='integrity_constraint_violation'; END $t$;
REVOKE ALL ON FUNCTION medicuria_analytics.programme_indicator_values_immutable() FROM PUBLIC;
CREATE TRIGGER programme_indicator_values_no_change BEFORE UPDATE OR DELETE ON medicuria_analytics.programme_indicator_values FOR EACH ROW EXECUTE FUNCTION medicuria_analytics.programme_indicator_values_immutable();
CREATE TRIGGER programme_indicator_values_no_truncate BEFORE TRUNCATE ON medicuria_analytics.programme_indicator_values FOR EACH STATEMENT EXECUTE FUNCTION medicuria_analytics.programme_indicator_values_immutable();

ALTER TABLE medicuria_analytics.programme_indicator_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_analytics.programme_indicator_values FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_analytics.programme_indicator_values FROM PUBLIC;
CREATE POLICY analytics_scoped_access ON medicuria_analytics.programme_indicator_values FOR ALL TO medicuria_analytics_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_analytics.programme_indicator_values TO medicuria_analytics_runtime;
SELECT medicuria_analytics_fence.m39_attach_cell_write_fence();
COMMIT;
