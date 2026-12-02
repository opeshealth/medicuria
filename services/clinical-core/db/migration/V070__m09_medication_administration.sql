-- MEDICURIA V070 - M09 medication administration and dose records. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Architecture v2.1 s7, s22.1, s22.2, hazards H01/H03/H04. Shapes follow HL7 FHIR R4 MedicationAdministration; the "five rights" and the independent double-check shape the
-- data model. Neither supplies a clinical value: every medication, unit, route and site is a TERMINOLOGY REFERENCE, and every list, window, reason set and witness rule lives in
-- medication_admin_policy, which ships EMPTY (no policy = refuse). No clinical column has a DEFAULT.
-- dose_id is NOT minted here or by M09: it is supplied by the order/schedule owner (M08) through org.medicuria.medication.MedicationPorts.DoseOrderPort. M08 has no table on main yet,
-- so there is deliberately no foreign key to an order table; adding one is part of integrating M08.
-- Additive; authority-free (R070 holds grants and policies). Everything is append-only; the only UPDATE in this file is the policy life cycle.

CREATE TABLE medication_admin_policy (
 tenant_id uuid NOT NULL,
 policy_version integer NOT NULL CHECK (policy_version >= 1),
 status text NOT NULL CHECK (status IN ('DRAFT','ACTIVE','RETIRED')),
 payload jsonb NOT NULL CHECK (jsonb_typeof(payload) = 'object'),
 evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 proposed_by uuid NOT NULL,
 proposed_at timestamptz NOT NULL,
 approved_by uuid,
 approved_at timestamptz,
 retired_at timestamptz,
 PRIMARY KEY (tenant_id, policy_version),
 FOREIGN KEY (tenant_id) REFERENCES hospital_tenants(tenant_id),
 CHECK ((status = 'DRAFT') = (approved_by IS NULL AND approved_at IS NULL)),
 CHECK (approved_by IS NULL OR approved_by <> proposed_by),
 CHECK ((status = 'RETIRED') = (retired_at IS NOT NULL))
);
CREATE UNIQUE INDEX medication_admin_policy_one_active ON medication_admin_policy (tenant_id) WHERE status = 'ACTIVE';
ALTER TABLE medication_admin_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_admin_policy FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_admin_policy FROM PUBLIC;

CREATE FUNCTION medication_admin_policy_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'administration policy is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' THEN RAISE EXCEPTION 'administration policy starts as DRAFT' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.policy_version,NEW.proposed_by,NEW.proposed_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.policy_version,OLD.proposed_by,OLD.proposed_at) THEN
  RAISE EXCEPTION 'policy identity and proposer are immutable' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'RETIRED' THEN RAISE EXCEPTION 'a retired policy is final' USING ERRCODE = '23514'; END IF;
 IF OLD.status = 'ACTIVE' THEN
  IF NEW.status <> 'RETIRED' OR ROW(NEW.payload,NEW.evidence_ref,NEW.authorization_ref,NEW.approved_by,NEW.approved_at) IS DISTINCT FROM ROW(OLD.payload,OLD.evidence_ref,OLD.authorization_ref,OLD.approved_by,OLD.approved_at) THEN
   RAISE EXCEPTION 'an active policy is immutable; retire it and propose a new version' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NEW.status = 'RETIRED' THEN RAISE EXCEPTION 'retire only an active policy' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'ACTIVE' AND (NEW.approved_by IS NULL OR NEW.approved_by = NEW.proposed_by OR NEW.payload = '{}'::jsonb) THEN
  RAISE EXCEPTION 'activation needs a non-empty payload and a checker other than the maker' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_admin_policy_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_admin_policy FOR EACH ROW EXECUTE FUNCTION medication_admin_policy_guard();

-- Bedside verification (M09-S02): one row per PASSED check. A failed check writes nothing here and is recorded in the hash-chained audit. Five rights are explicit columns and must all be true.
CREATE TABLE medication_dose_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 check_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
 dose_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version bigint NOT NULL CHECK (order_version >= 1),
 safety_revision bigint NOT NULL CHECK (safety_revision >= 1),
 safety_inputs jsonb NOT NULL CHECK (jsonb_typeof(safety_inputs) = 'array'),
 policy_version integer NOT NULL CHECK (policy_version >= 1),
 verification_source text NOT NULL CHECK (verification_source IN ('DEVICE','MANUAL')),
 identity_method text NOT NULL CHECK (identity_method ~ '^[A-Z][A-Z0-9_]{1,63}$'),
 attestation_ref text CHECK (attestation_ref IS NULL OR attestation_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 right_patient boolean NOT NULL CHECK (right_patient),
 right_medication boolean NOT NULL CHECK (right_medication),
 right_dose boolean NOT NULL CHECK (right_dose),
 right_route boolean NOT NULL CHECK (right_route),
 right_time boolean NOT NULL CHECK (right_time),
 witness_required boolean NOT NULL,
 checked_by uuid NOT NULL,
 checked_at timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, check_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (valid_until > checked_at),
 CHECK ((verification_source = 'DEVICE') = (attestation_ref IS NOT NULL))
);
CREATE INDEX medication_dose_checks_dose_idx ON medication_dose_checks (tenant_id, dose_id, checked_at);
ALTER TABLE medication_dose_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_dose_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_dose_checks FROM PUBLIC;

-- Independent double-check. The WITNESS performs this command under their own verified session (R070 forces witness_id to the acting identity), so a witness cannot be typed in by the administering nurse.
CREATE TABLE medication_dose_witness_attestations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 attestation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
 dose_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 purpose text NOT NULL CHECK (purpose IN ('ADMINISTRATION','CORRECTION')),
 check_id uuid,
 witness_id uuid NOT NULL,
 attested_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, attestation_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, check_id) REFERENCES medication_dose_checks(tenant_id, facility_id, check_id),
 CHECK (purpose = 'ADMINISTRATION' OR check_id IS NULL)
);
ALTER TABLE medication_dose_witness_attestations ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_dose_witness_attestations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_dose_witness_attestations FROM PUBLIC;

-- One final effect per dose (architecture entity DoseRecord: unique (tenant_id, dose_id)). HELD, REFUSED and OMITTED are final for that dose_id: a later dose needs a new dose_id from the order owner.
CREATE TABLE medication_dose_records (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 dose_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
 patient_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version bigint NOT NULL CHECK (order_version >= 1),
 outcome text NOT NULL CHECK (outcome IN ('ADMINISTERED','OMITTED','REFUSED','HELD')),
 check_id uuid,
 entry_mode text NOT NULL CHECK (entry_mode IN ('REALTIME','LATE','DOWNTIME')),
 medication_system text CHECK (medication_system IS NULL OR medication_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 medication_code text CHECK (medication_code IS NULL OR medication_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 medication_version text CHECK (medication_version IS NULL OR medication_version ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,63}$'),
 medication_display text CHECK (medication_display IS NULL OR length(btrim(medication_display)) BETWEEN 1 AND 200),
 dose_value numeric(18,6) CHECK (dose_value IS NULL OR dose_value > 0),
 dose_unit_system text CHECK (dose_unit_system IS NULL OR dose_unit_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 dose_unit_code text CHECK (dose_unit_code IS NULL OR dose_unit_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 route_system text CHECK (route_system IS NULL OR route_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 route_code text CHECK (route_code IS NULL OR route_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 site_system text CHECK (site_system IS NULL OR site_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 site_code text CHECK (site_code IS NULL OR site_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 occurred_at timestamptz NOT NULL,
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 escalation_ref text CHECK (escalation_ref IS NULL OR escalation_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 review_at timestamptz,
 late_reason_code text CHECK (late_reason_code IS NULL OR late_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 downtime_ref text CHECK (downtime_ref IS NULL OR downtime_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 witness_attestation_id uuid,
 witness_id uuid,
 actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 safety_snapshot_state text NOT NULL CHECK (safety_snapshot_state IN ('COMPLETE','NOT_EVALUATED')),
 safety_inputs jsonb NOT NULL CHECK (jsonb_typeof(safety_inputs) = 'array'),
 checked_safety_revision bigint NOT NULL CHECK (checked_safety_revision >= 1),
 committed_safety_revision bigint NOT NULL CHECK (committed_safety_revision >= checked_safety_revision),
 policy_version integer NOT NULL CHECK (policy_version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, dose_id),
 UNIQUE (tenant_id, facility_id, dose_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, witness_attestation_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, check_id) REFERENCES medication_dose_checks(tenant_id, facility_id, check_id),
 FOREIGN KEY (tenant_id, facility_id, witness_attestation_id) REFERENCES medication_dose_witness_attestations(tenant_id, facility_id, attestation_id),
 -- independent double-check: the witness is never the person who gave the dose
 CHECK (witness_id IS NULL OR witness_id <> actor_id),
 CHECK ((witness_id IS NULL) = (witness_attestation_id IS NULL)),
 -- an administration carries the five rights as given; the other outcomes carry a reason and no dose
 CHECK (outcome <> 'ADMINISTERED' OR (medication_system IS NOT NULL AND medication_code IS NOT NULL AND dose_value IS NOT NULL AND dose_unit_system IS NOT NULL AND dose_unit_code IS NOT NULL AND route_system IS NOT NULL AND route_code IS NOT NULL)),
 CHECK (outcome = 'ADMINISTERED' OR (reason_code IS NOT NULL AND dose_value IS NULL AND dose_unit_system IS NULL AND dose_unit_code IS NULL AND route_system IS NULL AND route_code IS NULL AND site_system IS NULL AND site_code IS NULL AND check_id IS NULL AND witness_id IS NULL)),
 CHECK ((site_system IS NULL) = (site_code IS NULL)),
 CHECK (outcome <> 'ADMINISTERED' OR entry_mode = 'DOWNTIME' OR check_id IS NOT NULL),
 CHECK ((entry_mode = 'DOWNTIME') = (downtime_ref IS NOT NULL)),
 CHECK ((entry_mode = 'REALTIME') = (late_reason_code IS NULL)),
 CHECK (entry_mode <> 'DOWNTIME' OR check_id IS NULL),
 CHECK (occurred_at <= recorded_at),
 -- only retrospective downtime documentation may be stored without a complete dose-time safety snapshot
 CHECK ((safety_snapshot_state = 'NOT_EVALUATED') = (outcome <> 'ADMINISTERED' OR entry_mode = 'DOWNTIME'))
);
CREATE INDEX medication_dose_records_patient_idx ON medication_dose_records (tenant_id, patient_id, occurred_at);
ALTER TABLE medication_dose_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_dose_records FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_dose_records FROM PUBLIC;

-- A correction is a separate linked record; the original row never changes.
CREATE TABLE medication_dose_corrections (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 correction_id uuid NOT NULL,
 command_id uuid NOT NULL,
 request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
 dose_id uuid NOT NULL,
 correction_seq integer NOT NULL CHECK (correction_seq >= 1),
 patient_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('AMEND','ENTERED_IN_ERROR')),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 dose_value numeric(18,6) CHECK (dose_value IS NULL OR dose_value > 0),
 dose_unit_system text CHECK (dose_unit_system IS NULL OR dose_unit_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 dose_unit_code text CHECK (dose_unit_code IS NULL OR dose_unit_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 route_system text CHECK (route_system IS NULL OR route_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 route_code text CHECK (route_code IS NULL OR route_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 site_system text CHECK (site_system IS NULL OR site_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 site_code text CHECK (site_code IS NULL OR site_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 occurred_at timestamptz,
 witness_attestation_id uuid,
 witness_id uuid,
 actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 committed_safety_revision bigint NOT NULL CHECK (committed_safety_revision >= 1),
 policy_version integer NOT NULL CHECK (policy_version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, correction_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, dose_id, correction_seq),
 UNIQUE (tenant_id, facility_id, witness_attestation_id),
 FOREIGN KEY (tenant_id, facility_id, dose_id) REFERENCES medication_dose_records(tenant_id, facility_id, dose_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, witness_attestation_id) REFERENCES medication_dose_witness_attestations(tenant_id, facility_id, attestation_id),
 CHECK (witness_id IS NULL OR witness_id <> actor_id),
 CHECK ((witness_id IS NULL) = (witness_attestation_id IS NULL)),
 CHECK ((dose_value IS NULL) = (dose_unit_system IS NULL) AND (dose_unit_system IS NULL) = (dose_unit_code IS NULL)),
 CHECK ((route_system IS NULL) = (route_code IS NULL)),
 CHECK ((site_system IS NULL) = (site_code IS NULL)),
 CHECK (kind <> 'ENTERED_IN_ERROR' OR (dose_value IS NULL AND route_system IS NULL AND site_system IS NULL AND occurred_at IS NULL)),
 CHECK (kind <> 'AMEND' OR dose_value IS NOT NULL OR route_system IS NOT NULL OR site_system IS NOT NULL OR occurred_at IS NOT NULL)
);
ALTER TABLE medication_dose_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_dose_corrections FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_dose_corrections FROM PUBLIC;

-- ---------------------------------------------------------------------------------------------------------------- guards (append-only, cross-row rules)

CREATE FUNCTION medication_dose_checks_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 RAISE EXCEPTION 'dose checks are append-only' USING ERRCODE = '23514';
END
$guard$;
CREATE TRIGGER medication_dose_checks_guard BEFORE UPDATE OR DELETE ON medication_dose_checks FOR EACH ROW EXECUTE FUNCTION medication_dose_checks_guard();

CREATE FUNCTION medication_witness_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE c record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'witness attestations are append-only' USING ERRCODE = '23514'; END IF;
 IF NEW.check_id IS NOT NULL THEN
  SELECT k.dose_id, k.patient_id, k.checked_by INTO c FROM medication_dose_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id;
  IF NOT FOUND OR c.dose_id <> NEW.dose_id OR c.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'the attestation must name a check of the same dose and patient' USING ERRCODE = '23514'; END IF;
  IF c.checked_by = NEW.witness_id THEN RAISE EXCEPTION 'the witness must differ from the person who performed the check' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_witness_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_dose_witness_attestations FOR EACH ROW EXECUTE FUNCTION medication_witness_guard();

CREATE FUNCTION medication_dose_records_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE c record; w record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'dose records are append-only; correct by adding a linked correction' USING ERRCODE = '23514'; END IF;
 IF NEW.check_id IS NOT NULL THEN
  SELECT k.dose_id, k.patient_id, k.order_version, k.safety_revision, k.checked_by, k.valid_until INTO c FROM medication_dose_checks k WHERE k.tenant_id = NEW.tenant_id AND k.facility_id = NEW.facility_id AND k.check_id = NEW.check_id;
  IF NOT FOUND OR c.dose_id <> NEW.dose_id OR c.patient_id <> NEW.patient_id OR c.order_version <> NEW.order_version THEN RAISE EXCEPTION 'the administration must cite a check of the same dose, patient and order version' USING ERRCODE = '23514'; END IF;
  IF c.safety_revision <> NEW.checked_safety_revision THEN RAISE EXCEPTION 'the administration must cite a check made at the current safety revision' USING ERRCODE = '23514'; END IF;
  IF c.checked_by <> NEW.actor_id THEN RAISE EXCEPTION 'the person who gives the dose must be the person who checked it' USING ERRCODE = '23514'; END IF;
  IF c.valid_until < NEW.recorded_at THEN RAISE EXCEPTION 'the check has expired' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.witness_attestation_id IS NOT NULL THEN
  SELECT a.dose_id, a.patient_id, a.purpose, a.witness_id, a.check_id INTO w FROM medication_dose_witness_attestations a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.attestation_id = NEW.witness_attestation_id;
  IF NOT FOUND OR w.dose_id <> NEW.dose_id OR w.patient_id <> NEW.patient_id OR w.purpose <> 'ADMINISTRATION' OR w.witness_id <> NEW.witness_id OR w.check_id IS DISTINCT FROM NEW.check_id THEN
   RAISE EXCEPTION 'the witness attestation does not match this administration' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_dose_records_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_dose_records FOR EACH ROW EXECUTE FUNCTION medication_dose_records_guard();

CREATE FUNCTION medication_dose_corrections_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE o record; prev record; w record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'dose corrections are append-only' USING ERRCODE = '23514'; END IF;
 SELECT r.outcome, r.patient_id INTO o FROM medication_dose_records r WHERE r.tenant_id = NEW.tenant_id AND r.dose_id = NEW.dose_id;
 IF NOT FOUND OR o.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'a correction must link to the record of the same patient' USING ERRCODE = '23514'; END IF;
 IF NEW.kind = 'AMEND' AND o.outcome <> 'ADMINISTERED' THEN RAISE EXCEPTION 'only an administration can be amended' USING ERRCODE = '23514'; END IF;
 IF NEW.correction_seq > 1 THEN
  SELECT p.kind INTO prev FROM medication_dose_corrections p WHERE p.tenant_id = NEW.tenant_id AND p.dose_id = NEW.dose_id AND p.correction_seq = NEW.correction_seq - 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'corrections are consecutive' USING ERRCODE = '23514'; END IF;
  IF prev.kind = 'ENTERED_IN_ERROR' THEN RAISE EXCEPTION 'entered-in-error is terminal' USING ERRCODE = '23514'; END IF;
 END IF;
 IF NEW.witness_attestation_id IS NOT NULL THEN
  SELECT a.dose_id, a.patient_id, a.purpose, a.witness_id INTO w FROM medication_dose_witness_attestations a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.attestation_id = NEW.witness_attestation_id;
  IF NOT FOUND OR w.dose_id <> NEW.dose_id OR w.patient_id <> NEW.patient_id OR w.purpose <> 'CORRECTION' OR w.witness_id <> NEW.witness_id THEN
   RAISE EXCEPTION 'the witness attestation does not match this correction' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_dose_corrections_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_dose_corrections FOR EACH ROW EXECUTE FUNCTION medication_dose_corrections_guard();
