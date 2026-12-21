-- M19 V1279: the unpaid list shows emergencies first (drawing 1, Cashier desk: "Everyone with a balance, emergencies first").
-- One row per arrival whose identity reception confirmed, with the one fact the cashier needs: was it an emergency that pays later
-- (EMERGENCY_PAY_LATER). Written by the capture worker at both consultation fee charge points, so the mark does not depend on that setting
-- (m19_arrival_payment_intents of V1277 is written only when the fee is charged at reception). References and a time only: no reason, no name,
-- no clinical content. A bill is marked by the patient's latest arrival up to its issue, so a later routine visit is never marked.
-- Append-only. Rollback: DROP TABLE medicuria_operations.m19_patient_arrivals (nothing else reads it).
BEGIN;
CREATE TABLE medicuria_operations.m19_patient_arrivals(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 arrival_ref uuid NOT NULL,            -- the M03 arrival, opaque
 patient_ref uuid NOT NULL,
 emergency boolean NOT NULL,
 identified_at timestamptz NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,arrival_ref)
);
CREATE INDEX m19_patient_arrivals_latest ON medicuria_operations.m19_patient_arrivals(cell_id,facility_id,patient_ref,identified_at DESC);
CREATE TRIGGER m19_patient_arrivals_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_patient_arrivals
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();
CREATE TRIGGER m19_patient_arrivals_notrunc BEFORE TRUNCATE ON medicuria_operations.m19_patient_arrivals
 FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_forbid_mutation();

ALTER TABLE medicuria_operations.m19_patient_arrivals ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_patient_arrivals FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_patient_arrivals FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_patient_arrivals FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m19_patient_arrivals TO medicuria_operations_runtime;
DO $g$
BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
