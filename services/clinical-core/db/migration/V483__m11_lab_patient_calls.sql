-- M11 laboratory patient call (owner request 2026-12-09: "click on any patient to collect sample and call them"). The technician calls the patient of an
-- open order to the collection point and records whether they answered. A call is a fact, never a decision: it does not move the order status machine,
-- and it carries no clinical content. Append-only; the command row in lab_command_audit (hash-chained) is the audit record and the idempotency record.
BEGIN;
CREATE TABLE lab_patient_calls (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 call_id uuid NOT NULL,
 command_id uuid NOT NULL,
 order_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('CALLED','NO_ANSWER')),
 called_by uuid NOT NULL,
 called_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, call_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX lab_patient_calls_order_idx ON lab_patient_calls(tenant_id, facility_id, order_id, called_at DESC);
CREATE FUNCTION lab_patient_calls_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE order_patient uuid; order_status text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'laboratory patient calls are append-only' USING ERRCODE = '23514'; END IF;
 SELECT patient_id, status INTO order_patient, order_status FROM lab_orders WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND order_id = NEW.order_id;
 IF order_patient IS DISTINCT FROM NEW.patient_id THEN RAISE EXCEPTION 'call patient differs from the order patient' USING ERRCODE = '23514'; END IF;
 IF order_status NOT IN ('ACCEPTED','RECOLLECT_REQUIRED') THEN RAISE EXCEPTION 'a patient is called only while a specimen is awaited' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_patient_calls_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_patient_calls FOR EACH ROW EXECUTE FUNCTION lab_patient_calls_guard();
CREATE TRIGGER lab_patient_calls_no_truncate BEFORE TRUNCATE ON lab_patient_calls FOR EACH STATEMENT EXECUTE FUNCTION lab_patient_calls_guard();
ALTER TABLE lab_patient_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_patient_calls FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_patient_calls FROM PUBLIC;
CREATE TRIGGER m39_cell_write_fence BEFORE INSERT OR UPDATE OR DELETE OR TRUNCATE ON lab_patient_calls
 FOR EACH STATEMENT EXECUTE FUNCTION public.m39_require_cell_write_placement();
COMMIT;
