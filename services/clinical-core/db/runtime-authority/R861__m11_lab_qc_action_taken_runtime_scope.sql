-- MEDICURIA R861 (runtime-authority overlay) - M11 QC action taken (V861). Apply AFTER V861.
-- lab_qc_runs keeps its R512 policies and table-level SELECT, INSERT grants, which cover the new column; no UPDATE is granted, so a
-- recorded corrective action is never edited. This overlay only proves the role exists and the grant is still in place.
BEGIN;
DO $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='medicuria_clinical_runtime') THEN
  RAISE EXCEPTION 'provision medicuria_clinical_runtime before applying R861';
 END IF;
 IF NOT has_table_privilege('medicuria_clinical_runtime','lab_qc_runs','INSERT') OR has_table_privilege('medicuria_clinical_runtime','lab_qc_runs','UPDATE') THEN
  RAISE EXCEPTION 'R861: lab_qc_runs must stay insert-only for medicuria_clinical_runtime (apply R512 first)';
 END IF;
END $guard$;
COMMIT;
