-- MEDICURIA V040 - M04 ward privilege grants and admission consent evidence. Additive only. Authority-free like V001-V039 (no GRANT / CREATE POLICY):
-- scoped policies and least-privilege grants live in db/runtime-authority/R040. Synthetic-fixture tested only; no hospital acceptance is implied.
-- These tables hold the facts a bed-placement guard checks (who may admit into a ward; whether admission consent is on record). What a hospital
-- accepts as a valid privilege or consent basis is policy it must supply; the model only records evidence references and fails closed without them.

CREATE TABLE ward_staff_grants (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 grant_id uuid NOT NULL,
 ward_id uuid NOT NULL,
 staff_id uuid NOT NULL,
 privilege text NOT NULL CHECK (privilege IN ('ADMIT','TRANSFER','DISCHARGE')),
 granted_by uuid NOT NULL,
 granted_at timestamptz NOT NULL,
 valid_until timestamptz,
 revoked_by uuid,
 revoked_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, grant_id),
 FOREIGN KEY (tenant_id, facility_id, ward_id) REFERENCES ward_units(tenant_id, facility_id, ward_id),
 CHECK (granted_by <> staff_id),
 CHECK (valid_until IS NULL OR valid_until > granted_at),
 CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
 CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);
CREATE UNIQUE INDEX ward_staff_one_live_grant ON ward_staff_grants(tenant_id, facility_id, ward_id, staff_id, privilege) WHERE revoked_at IS NULL;
CREATE INDEX ward_staff_grants_staff_idx ON ward_staff_grants(tenant_id, facility_id, staff_id);

CREATE TABLE admission_consents (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 consent_id uuid NOT NULL,
 command_id uuid NOT NULL,
 seq bigint GENERATED ALWAYS AS IDENTITY,
 encounter_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 decision text NOT NULL CHECK (decision IN ('GRANTED','REFUSED','WITHDRAWN')),
 basis text NOT NULL CHECK (basis IN ('PATIENT','LEGAL_REPRESENTATIVE')),
 evidence_ref text NOT NULL CHECK (length(btrim(evidence_ref)) BETWEEN 3 AND 200),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, consent_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (seq),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id)
);
CREATE INDEX admission_consents_encounter_idx ON admission_consents(tenant_id, facility_id, encounter_id, seq);

ALTER TABLE ward_staff_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE ward_staff_grants FORCE ROW LEVEL SECURITY;
ALTER TABLE admission_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE admission_consents FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ward_staff_grants, admission_consents FROM PUBLIC;

-- A grant may only ever be revoked, once; nothing else about it changes and it is never deleted.
CREATE FUNCTION ward_staff_grants_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'ward grants are never deleted' USING ERRCODE = '23514'; END IF;
 IF OLD.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'a revoked grant is final' USING ERRCODE = '23514'; END IF;
 IF NEW.tenant_id <> OLD.tenant_id OR NEW.facility_id <> OLD.facility_id OR NEW.grant_id <> OLD.grant_id OR NEW.ward_id <> OLD.ward_id
    OR NEW.staff_id <> OLD.staff_id OR NEW.privilege <> OLD.privilege OR NEW.granted_by <> OLD.granted_by OR NEW.granted_at <> OLD.granted_at
    OR NEW.valid_until IS DISTINCT FROM OLD.valid_until THEN
  RAISE EXCEPTION 'grant identity is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER ward_staff_grants_guard BEFORE UPDATE OR DELETE ON ward_staff_grants FOR EACH ROW EXECUTE FUNCTION ward_staff_grants_guard();

-- Consent evidence is append-only: a withdrawal is a new row, never an edit.
CREATE FUNCTION admission_consents_immutable() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'admission consent evidence is append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER admission_consents_immutable BEFORE UPDATE OR DELETE ON admission_consents FOR EACH ROW EXECUTE FUNCTION admission_consents_immutable();
