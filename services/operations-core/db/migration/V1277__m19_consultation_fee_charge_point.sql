-- V1277: M19 consultation fee charge point (owner decision 2026-12-20: "make my decision configurable").
-- Facility setting M19/consultation_fee_charge_point = TRIAGE (shipped, the V486 behaviour) | RECEPTION, stored in the generic V200
-- facility_settings table (history + reason written by FacilitySettings.change in the same transaction).
-- When RECEPTION, the capture worker reads M03 consultation.arrival.identified and keeps the payment choice reception made for each arrival here.
-- Append-only: a payment choice, and above all a deferred-payment decision (EMERGENCY_PAY_LATER, with reason and author), is never edited or deleted.
-- Rollback: DROP TABLE medicuria_operations.m19_arrival_payment_intents; DROP the two trigger functions below.
BEGIN;

-- The setting holds exactly one of the two codes the worker understands; PostgreSQL refuses anything else, as the Java SettingSpec does.
CREATE OR REPLACE FUNCTION medicuria_operations.m19_charge_point_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.module_id <> 'M19' OR NEW.setting_key <> 'consultation_fee_charge_point' THEN RETURN NEW; END IF;
 IF jsonb_typeof(NEW.value) <> 'string' OR NEW.value #>> '{}' NOT IN ('TRIAGE','RECEPTION') THEN
  RAISE EXCEPTION 'consultation_fee_charge_point is TRIAGE or RECEPTION' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS m19_charge_point_guard ON medicuria_operations.facility_settings;
CREATE TRIGGER m19_charge_point_guard BEFORE INSERT OR UPDATE ON medicuria_operations.facility_settings
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_charge_point_guard();

-- One row per reception arrival: what reception chose at Confirm identity. arrival_ref is the M03 arrival id, which is also the visit_ref of the
-- consultation fee account and the source_ref of its TRIAGE_ARRIVAL billable item, so the cashier list and the queue clearance find it.
CREATE TABLE medicuria_operations.m19_arrival_payment_intents(
 cell_id uuid NOT NULL,facility_id uuid NOT NULL,
 arrival_ref uuid NOT NULL,
 patient_ref uuid NOT NULL,
 payment_intent varchar(24) NOT NULL CHECK(payment_intent IN('SEND_TO_CASHIER','INSURANCE_CHECKED','EMERGENCY_PAY_LATER')),
 pay_later_reason varchar(300) CHECK(pay_later_reason IS NULL OR (length(btrim(pay_later_reason))>0 AND pay_later_reason !~ '[[:cntrl:]]')),
 decided_by uuid,
 identified_at timestamptz NOT NULL,
 -- the charge point in force when the choice was captured: only RECEPTION captures choices, stamped so nobody can bypass the setting
 charge_point varchar(10) NOT NULL CHECK(charge_point='RECEPTION'),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(cell_id,facility_id,arrival_ref),
 -- a deferred payment always says why and who decided it
 CONSTRAINT m19_api_pay_later CHECK(payment_intent<>'EMERGENCY_PAY_LATER' OR (pay_later_reason IS NOT NULL AND decided_by IS NOT NULL))
);

CREATE OR REPLACE FUNCTION medicuria_operations.m19_arrival_payment_intents_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'm19_arrival_payment_intents is append-only' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER m19_arrival_payment_intents_append_only BEFORE UPDATE OR DELETE ON medicuria_operations.m19_arrival_payment_intents
 FOR EACH ROW EXECUTE FUNCTION medicuria_operations.m19_arrival_payment_intents_append_only();

ALTER TABLE medicuria_operations.m19_arrival_payment_intents ENABLE ROW LEVEL SECURITY;
ALTER TABLE medicuria_operations.m19_arrival_payment_intents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medicuria_operations.m19_arrival_payment_intents FROM PUBLIC;
CREATE POLICY operations_scoped_domain ON medicuria_operations.m19_arrival_payment_intents FOR ALL TO medicuria_operations_runtime
 USING (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid)
 WITH CHECK (cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid);
GRANT SELECT,INSERT ON medicuria_operations.m19_arrival_payment_intents TO medicuria_operations_runtime;

DO $g$
BEGIN
 IF to_regprocedure('medicuria_operations_fence.m39_attach_cell_write_fence()') IS NOT NULL THEN PERFORM medicuria_operations_fence.m39_attach_cell_write_fence(); END IF;
END $g$;
COMMIT;
