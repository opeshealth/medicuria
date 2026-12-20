-- Reasons recorded against a stock count variance or a ward's consumption variance (drawn stock office "Record reason" on the count
-- reconciliation and ward consumption pages). Each reason is its own row, never edited or deleted: a later reason for the same subject
-- is added and the newest is shown. The reason code comes from the hospital's lists (M22 adjustment_reasons for counts,
-- ward_consumption_reasons for wards). FORCE row-level security per hospital cell and facility.
BEGIN;

CREATE TABLE medicuria_operations.stock_variance_reasons(
 reason_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 subject_kind varchar(20) NOT NULL CHECK(subject_kind IN('COUNT','WARD_CONSUMPTION')),
 subject_ref varchar(160) NOT NULL CHECK(subject_ref ~ '^[A-Za-z0-9_.:/-]{1,160}$'),
 period_month date CHECK(period_month IS NULL OR period_month=date_trunc('month',period_month)::date),
 reason_code varchar(24) NOT NULL CHECK(reason_code ~ '^[A-Z0-9_]{1,24}$'),
 narrative varchar(1000) CHECK(narrative IS NULL OR (btrim(narrative)<>'' AND narrative !~ '[[:cntrl:]]')),
 recorded_by uuid NOT NULL,
 command_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(cell_id,facility_id,recorded_by,command_id),
 CHECK((subject_kind='WARD_CONSUMPTION')=(period_month IS NOT NULL))
);
CREATE INDEX stock_variance_reasons_subject ON medicuria_operations.stock_variance_reasons(cell_id,facility_id,subject_kind,subject_ref,recorded_at);

CREATE FUNCTION medicuria_operations.stock_variance_reasons_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'stock_variance_reason_append_only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER stock_variance_reasons_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.stock_variance_reasons
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.stock_variance_reasons_append_only();

ALTER TABLE medicuria_operations.stock_variance_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.stock_variance_reasons FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.stock_variance_reasons FROM PUBLIC;
CREATE POLICY operations_scoped_m22 ON medicuria_operations.stock_variance_reasons FOR ALL TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid
    AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.stock_variance_reasons TO medicuria_operations_runtime;

SELECT medicuria_operations_fence.m39_attach_cell_write_fence();
COMMIT;
