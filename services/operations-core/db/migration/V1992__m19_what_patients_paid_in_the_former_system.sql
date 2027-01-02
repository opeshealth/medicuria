-- V1992 (M19, additive): what a patient paid at the cash desk of the hospital's former system, and the deposits taken there.
--  * History only. No amount here is part of an account, a bill, a shift, the ledger or any total of Medicuria; nothing can be paid, refunded or owed.
--  * One row for each payment or deposit, with its number, time, cashier, amount and discount as the former system held them. lines is an array of
--    [kind, name, quantity, unit price]. The lists of the cash desk (former_record_sets) name no patient; this table is the patient's side of them.
--  * Read by m19:read, as every bill is, and each opening leaves a line in m19_bill_reads (FORMER_PAYMENTS, record_id is the patient) in the same transaction.
--  * Written once by the loader (database administrator); the service may only read. No one changes or deletes a row.
BEGIN;
CREATE TABLE medicuria_operations.m19_former_payments(
 cell_id uuid NOT NULL, facility_id uuid NOT NULL,
 payment_id uuid NOT NULL,
 patient_ref uuid NOT NULL,
 kind varchar(8) NOT NULL CHECK(kind IN('PAYMENT','DEPOSIT')),
 former_number varchar(40) NOT NULL CHECK(btrim(former_number)<>''),
 recorded_at timestamptz NOT NULL,
 currency varchar(3) NOT NULL CHECK(currency ~ '^[A-Z]{3}$'),
 amount_minor bigint NOT NULL CHECK(amount_minor>=0),
 discount_minor bigint NOT NULL DEFAULT 0 CHECK(discount_minor>=0),
 cashier_name varchar(200) CHECK(btrim(cashier_name)<>''),
 source_code varchar(20) CHECK(btrim(source_code)<>''),        -- the former system's own code of the payment; its meaning is not known here
 lines jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(lines)='array'),
 source_table varchar(63) NOT NULL CHECK(btrim(source_table)<>''), source_id varchar(40) NOT NULL CHECK(btrim(source_id)<>''),
 import_ref varchar(120) NOT NULL CHECK(btrim(import_ref)<>''),
 imported_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 CHECK(recorded_at<imported_at),
 PRIMARY KEY(cell_id,facility_id,payment_id),
 UNIQUE(cell_id,facility_id,source_table,source_id)
);
CREATE INDEX m19_former_payments_of_patient ON medicuria_operations.m19_former_payments(cell_id,facility_id,patient_ref,recorded_at DESC,payment_id);

CREATE FUNCTION medicuria_operations.m19_former_payments_unchangeable() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $f$
BEGIN
 RAISE EXCEPTION 'former_payments_unchangeable' USING ERRCODE='23514';
END $f$;
REVOKE ALL ON FUNCTION medicuria_operations.m19_former_payments_unchangeable() FROM PUBLIC;
CREATE TRIGGER m19_former_payments_fixed BEFORE UPDATE OR DELETE ON medicuria_operations.m19_former_payments FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_former_payments_unchangeable();
CREATE TRIGGER m19_former_payments_no_truncate BEFORE TRUNCATE ON medicuria_operations.m19_former_payments FOR EACH STATEMENT EXECUTE FUNCTION medicuria_operations.m19_former_payments_unchangeable();

ALTER TABLE medicuria_operations.m19_former_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_former_payments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_former_payments FROM PUBLIC;
CREATE POLICY operations_scoped_read ON medicuria_operations.m19_former_payments FOR SELECT TO medicuria_operations_runtime
 USING (cell_id = NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id = NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT ON medicuria_operations.m19_former_payments TO medicuria_operations_runtime;

ALTER TABLE medicuria_operations.m19_bill_reads DROP CONSTRAINT m19_bill_reads_opened_check;
ALTER TABLE medicuria_operations.m19_bill_reads ADD CONSTRAINT m19_bill_reads_opened_check CHECK(opened IN('INVOICE','ACCOUNT','PRINTED_COPY','FORMER_PAYMENTS'));

-- The cell write fence (V159) covers the new table as every other table.
DO $g$ BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
