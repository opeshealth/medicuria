-- MEDICURIA V064 - M08 order-owned dose issuance: dose_id is minted here, never at administration (architecture v2.1 s22.2; hazard H03). [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Contract: docs/program/mega600/M08_DOSE_ISSUANCE_CONTRACT_2026-11-09.md. The times are supplied by the caller: no schedule is derived from a frequency code here. Append-only. Additive; authority-free (see R064).
CREATE TABLE medication_order_doses (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dose_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version integer NOT NULL CHECK (order_version >= 1),
 patient_id uuid NOT NULL,
 scheduled_at timestamptz NOT NULL,
 command_id uuid NOT NULL,
 issued_by uuid NOT NULL,
 issued_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, dose_id),
 UNIQUE (tenant_id, order_id, scheduled_at),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES medication_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX medication_order_doses_patient ON medication_order_doses (tenant_id, facility_id, patient_id, scheduled_at);
ALTER TABLE medication_order_doses ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_order_doses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_order_doses FROM PUBLIC;
CREATE TRIGGER medication_order_doses_append_only BEFORE UPDATE OR DELETE ON medication_order_doses FOR EACH ROW EXECUTE FUNCTION medication_append_only();

CREATE FUNCTION medication_dose_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM medication_orders o WHERE o.tenant_id = NEW.tenant_id AND o.order_id = NEW.order_id AND o.patient_id = NEW.patient_id AND o.status = 'AUTHORIZED' AND o.current_version = NEW.order_version) THEN
  RAISE EXCEPTION 'a dose is issued against the current version of an authorized order of the same patient' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_dose_guard BEFORE INSERT ON medication_order_doses FOR EACH ROW EXECUTE FUNCTION medication_dose_guard();
