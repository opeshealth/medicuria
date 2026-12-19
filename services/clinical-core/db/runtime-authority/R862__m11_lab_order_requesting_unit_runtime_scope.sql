-- MEDICURIA R862 (runtime-authority overlay) - M11 requesting unit (V862). Apply AFTER V862. No new grant: the columns are written by the
-- existing INSERT grant on lab_orders and are never updated. This overlay proves the order stamp stays write-once and that the runtime
-- role can read the M04 ward of a patient that BedWorkReads.CURRENT_WARD_OF_PATIENT uses.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R862';
 END IF;
 IF has_column_privilege('medicuria_clinical_runtime','lab_orders','requesting_unit','UPDATE')
    OR has_column_privilege('medicuria_clinical_runtime','lab_orders','requesting_unit_source','UPDATE') THEN
  RAISE EXCEPTION 'R862: the requesting unit of a lab order must stay write-once';
 END IF;
 IF NOT (has_table_privilege('medicuria_clinical_runtime','bed_assignments','SELECT') AND has_table_privilege('medicuria_clinical_runtime','ward_beds','SELECT')
    AND has_table_privilege('medicuria_clinical_runtime','ward_units','SELECT')) THEN
  RAISE EXCEPTION 'R862: medicuria_clinical_runtime needs SELECT on the M04 ward tables (apply the M04 runtime overlays first)';
 END IF;
END $guard$;
COMMIT;
