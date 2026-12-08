-- MEDICURIA M28 V013 (additive): a DHIS2 data value set downloaded or sent from a statistical report is a delivery event of its own kind,
-- EXPORT_DHIS2, beside the prints and the CSV, XLSX and PDF exports. Existing rows are untouched; only the list of accepted kinds grows.
BEGIN;
DO $c$
DECLARE check_name text;
BEGIN
 SELECT conname INTO check_name FROM pg_constraint
  WHERE conrelid='medicuria_analytics.stat_report_outputs'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%EXPORT_PDF%';
 IF check_name IS NULL THEN RAISE EXCEPTION 'm28_v013: the kind check of stat_report_outputs was not found'; END IF;
 EXECUTE format('ALTER TABLE medicuria_analytics.stat_report_outputs DROP CONSTRAINT %I',check_name);
END $c$;
ALTER TABLE medicuria_analytics.stat_report_outputs ADD CONSTRAINT stat_report_outputs_kind
 CHECK(kind IN('PRINT','EXPORT_CSV','EXPORT_XLSX','EXPORT_PDF','EXPORT_DHIS2'));
COMMIT;
