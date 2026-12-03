-- MEDICURIA V061 - M08 medication orders, versions, safety assessments and independent checks. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Architecture v2.1 s5/s7/s22.1; hazards H02, H04. Column shape follows HL7 FHIR R4 MedicationRequest (status, intent, priority, medicationReference, subject, encounter, authoredOn,
-- requester, reasonReference, dosageInstruction, dispenseRequest). The drug is held BY REFERENCE to an M30 formulary entry and version; route, frequency and units are coded references.
-- There is no drug list, dose limit or unit table here. Numbers are stored exactly: no rounding and no unit conversion happen in this module.
-- The independent double-check convention shapes the workflow; whether a drug needs the check is an M30 flag (ISMP high-alert convention as configuration).
CREATE TABLE medication_orders (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 prescriber_id uuid NOT NULL,
 current_version integer NOT NULL CHECK (current_version >= 1),
 status text NOT NULL CHECK (status IN ('DRAFT','AUTHORIZED','HELD','COMPLETED','DISCONTINUED','CANCELLED')),
 authorized_by uuid,
 assessed_post_revision bigint CHECK (assessed_post_revision IS NULL OR assessed_post_revision >= 2),
 created_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, order_id),
 UNIQUE (tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
CREATE INDEX medication_orders_patient ON medication_orders (tenant_id, patient_id, status);
CREATE INDEX medication_orders_worklist ON medication_orders (tenant_id, facility_id, status, updated_at DESC);

CREATE TABLE medication_order_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_id uuid NOT NULL,
 version integer NOT NULL CHECK (version >= 1),
 status text NOT NULL CHECK (status IN ('DRAFT','AUTHORIZED','HELD','COMPLETED','DISCONTINUED','CANCELLED')),
 command_id uuid NOT NULL,
 formulary_entry_id uuid NOT NULL,
 formulary_version bigint NOT NULL CHECK (formulary_version >= 1),
 medication_display text NOT NULL CHECK (length(btrim(medication_display)) BETWEEN 1 AND 400),
 form_system text, form_code text,
 high_alert boolean NOT NULL,
 priority text NOT NULL CHECK (priority IN ('routine','urgent','asap','stat')),
 dose_value numeric(18,6) NOT NULL CHECK (dose_value > 0),
 dose_unit_system text NOT NULL, dose_unit_code text NOT NULL,
 route_system text NOT NULL, route_code text NOT NULL,
 frequency_system text NOT NULL, frequency_code text NOT NULL,
 as_needed boolean NOT NULL,
 duration_value numeric(18,6) CHECK (duration_value IS NULL OR duration_value > 0),
 duration_unit_system text, duration_unit_code text,
 dispense_quantity_value numeric(18,6) CHECK (dispense_quantity_value IS NULL OR dispense_quantity_value > 0),
 dispense_unit_system text, dispense_unit_code text,
 indication_diagnosis_id uuid,
 indication_text text CHECK (indication_text IS NULL OR length(btrim(indication_text)) BETWEEN 1 AND 400),
 weight_value numeric(18,6) CHECK (weight_value IS NULL OR weight_value > 0),
 weight_unit_system text, weight_unit_code text,
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 effective_at timestamptz,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, order_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES medication_orders(tenant_id, facility_id, order_id),
 CHECK (indication_diagnosis_id IS NOT NULL OR indication_text IS NOT NULL),
 CHECK ((form_system IS NULL) = (form_code IS NULL)),
 CHECK ((duration_value IS NULL) = (duration_unit_code IS NULL) AND (duration_unit_code IS NULL) = (duration_unit_system IS NULL)),
 CHECK ((dispense_quantity_value IS NULL) = (dispense_unit_code IS NULL) AND (dispense_unit_code IS NULL) = (dispense_unit_system IS NULL)),
 CHECK ((weight_value IS NULL) = (weight_unit_code IS NULL) AND (weight_unit_code IS NULL) = (weight_unit_system IS NULL))
);

-- Append-only record of every safety evaluation: the revision read under the lock, the input versions, what was missing or stale, the rule package and its hash, the outcome.
CREATE TABLE medication_safety_assessments (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 assessment_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version integer NOT NULL CHECK (order_version >= 1),
 patient_id uuid NOT NULL,
 command_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('REQUEST','AUTHORIZE','REASSESS')),
 safety_revision bigint NOT NULL CHECK (safety_revision >= 1),
 post_revision bigint CHECK (post_revision IS NULL OR post_revision >= 2),
 registry_version integer NOT NULL CHECK (registry_version >= 1),
 rule_package_version integer NOT NULL CHECK (rule_package_version >= 1),
 rule_package_hash text NOT NULL CHECK (rule_package_hash ~ '^[0-9a-f]{64}$'),
 input_versions jsonb NOT NULL CHECK (jsonb_typeof(input_versions) = 'array'),
 missing_input_ids text[] NOT NULL,
 stale_input_ids text[] NOT NULL,
 snapshot_complete boolean NOT NULL,
 outcome text NOT NULL CHECK (outcome IN ('PASS','OVERRIDDEN','REVIEW_REQUIRED','REJECT','INPUTS_INCOMPLETE')),
 findings jsonb NOT NULL CHECK (jsonb_typeof(findings) = 'array'),
 override_reason_code text CHECK (override_reason_code IS NULL OR override_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, assessment_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES medication_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((outcome = 'OVERRIDDEN') = (override_reason_code IS NOT NULL)),
 CHECK (outcome NOT IN ('PASS','OVERRIDDEN') OR snapshot_complete),
 CHECK (snapshot_complete = (cardinality(missing_input_ids) = 0 AND cardinality(stale_input_ids) = 0)),
 CHECK (post_revision IS NULL OR post_revision = safety_revision + 1)
);
CREATE INDEX medication_assessments_order ON medication_safety_assessments (tenant_id, order_id, recorded_at DESC);

-- Independent double-check, bound to one exact order version. The checker can be neither the prescriber nor the authorizer (enforced below, not only in the service).
CREATE TABLE medication_independent_checks (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_id uuid NOT NULL,
 order_version integer NOT NULL CHECK (order_version >= 1),
 checked_by uuid NOT NULL,
 command_id uuid NOT NULL,
 checked_at timestamptz NOT NULL,
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, order_id, order_version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES medication_orders(tenant_id, facility_id, order_id)
);
ALTER TABLE medication_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_orders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_orders FROM PUBLIC;
ALTER TABLE medication_order_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_order_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_order_versions FROM PUBLIC;
ALTER TABLE medication_safety_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_safety_assessments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_safety_assessments FROM PUBLIC;
ALTER TABLE medication_independent_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_independent_checks FORCE ROW LEVEL SECURITY;
REVOKE ALL ON medication_independent_checks FROM PUBLIC;

CREATE TRIGGER medication_order_versions_append_only BEFORE UPDATE OR DELETE ON medication_order_versions FOR EACH ROW EXECUTE FUNCTION medication_append_only();
CREATE TRIGGER medication_assessments_append_only BEFORE UPDATE OR DELETE ON medication_safety_assessments FOR EACH ROW EXECUTE FUNCTION medication_append_only();
CREATE TRIGGER medication_checks_append_only BEFORE UPDATE OR DELETE ON medication_independent_checks FOR EACH ROW EXECUTE FUNCTION medication_append_only();

CREATE FUNCTION medication_check_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE o medication_orders%ROWTYPE;
BEGIN
 SELECT * INTO o FROM medication_orders m WHERE m.tenant_id = NEW.tenant_id AND m.order_id = NEW.order_id;
 IF NOT FOUND OR o.current_version <> NEW.order_version OR o.status NOT IN ('DRAFT','HELD') THEN RAISE EXCEPTION 'a check binds the current version of a draft or held order' USING ERRCODE = '23514'; END IF;
 IF NEW.checked_by = o.prescriber_id THEN RAISE EXCEPTION 'the independent checker cannot be the prescriber' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_check_guard BEFORE INSERT ON medication_independent_checks FOR EACH ROW EXECUTE FUNCTION medication_check_guard();

-- Lifecycle in the database: draft -> authorized -> held/completed/discontinued; cancellation is a separate terminal state. Authorization needs a passing AUTHORIZE assessment of this exact
-- version, made at the revision immediately before the current one (so a stale assessment cannot be presented as current), and the independent check when the version is high-alert.
CREATE FUNCTION medication_order_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE current_rev bigint; needs_check boolean;
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'orders are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'DRAFT' OR NEW.current_version <> 1 OR NEW.assessed_post_revision IS NOT NULL OR NEW.authorized_by IS NOT NULL THEN
   RAISE EXCEPTION 'an order starts as draft version 1' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.patient_id,NEW.encounter_id,NEW.prescriber_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.order_id,OLD.patient_id,OLD.encounter_id,OLD.prescriber_id,OLD.created_at) THEN
  RAISE EXCEPTION 'order identity columns are immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.current_version NOT IN (OLD.current_version, OLD.current_version + 1) THEN RAISE EXCEPTION 'order version advances by one' USING ERRCODE = '23514'; END IF;
 IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'DRAFT' AND NEW.status IN ('AUTHORIZED','CANCELLED'))
    OR (OLD.status = 'AUTHORIZED' AND NEW.status IN ('HELD','COMPLETED','DISCONTINUED','CANCELLED'))
    OR (OLD.status = 'HELD' AND NEW.status IN ('AUTHORIZED','COMPLETED','DISCONTINUED','CANCELLED'))) THEN
  RAISE EXCEPTION 'illegal order transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.status <> OLD.status AND NEW.current_version <> OLD.current_version + 1 THEN RAISE EXCEPTION 'a status change is a new version' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'DRAFT' AND NEW.status = OLD.status AND NEW.current_version <> OLD.current_version THEN RAISE EXCEPTION 'only a draft is revised in place' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'AUTHORIZED' AND OLD.status <> 'AUTHORIZED' THEN
  SELECT s.safety_revision INTO current_rev FROM patient_safety_state s WHERE s.tenant_id = NEW.tenant_id AND s.patient_id = NEW.patient_id;
  IF NEW.authorized_by IS NULL OR NEW.assessed_post_revision IS NULL OR NEW.assessed_post_revision IS DISTINCT FROM current_rev THEN
   RAISE EXCEPTION 'authorization needs an assessment at the current safety revision' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM medication_safety_assessments a WHERE a.tenant_id = NEW.tenant_id AND a.order_id = NEW.order_id AND a.order_version = NEW.current_version AND a.kind = 'AUTHORIZE'
                 AND a.outcome IN ('PASS','OVERRIDDEN') AND a.post_revision = NEW.assessed_post_revision AND a.recorded_by = NEW.authorized_by) THEN
   RAISE EXCEPTION 'authorization needs a passing assessment of this version by the authorizer' USING ERRCODE = '23514';
  END IF;
  SELECT v.high_alert INTO needs_check FROM medication_order_versions v WHERE v.tenant_id = NEW.tenant_id AND v.order_id = NEW.order_id AND v.version = NEW.current_version;
  IF needs_check IS NULL THEN RAISE EXCEPTION 'the authorized version must exist first' USING ERRCODE = '23514'; END IF;
  IF needs_check AND NOT EXISTS (SELECT 1 FROM medication_independent_checks c WHERE c.tenant_id = NEW.tenant_id AND c.order_id = NEW.order_id AND c.order_version = OLD.current_version
                 AND c.checked_by <> NEW.prescriber_id AND c.checked_by <> NEW.authorized_by) THEN
   RAISE EXCEPTION 'a high-alert order needs an independent check by a third person' USING ERRCODE = '23514';
  END IF;
 ELSIF NEW.assessed_post_revision IS DISTINCT FROM OLD.assessed_post_revision THEN
  IF NEW.status NOT IN ('AUTHORIZED','HELD') OR NEW.assessed_post_revision IS NULL OR (OLD.assessed_post_revision IS NOT NULL AND NEW.assessed_post_revision <= OLD.assessed_post_revision)
     OR NOT EXISTS (SELECT 1 FROM medication_safety_assessments a WHERE a.tenant_id = NEW.tenant_id AND a.order_id = NEW.order_id AND a.kind = 'REASSESS' AND a.outcome = 'PASS' AND a.safety_revision = NEW.assessed_post_revision) THEN
   RAISE EXCEPTION 'the assessed revision only moves forward on a passing reassessment' USING ERRCODE = '23514';
  END IF;
 END IF;
 NEW.updated_at := transaction_timestamp();
 RETURN NEW;
END
$guard$;
CREATE TRIGGER medication_order_guard BEFORE INSERT OR UPDATE OR DELETE ON medication_orders FOR EACH ROW EXECUTE FUNCTION medication_order_guard();

-- At commit the head must describe a version row with the same status: the head cannot drift from the append-only history.
CREATE FUNCTION medication_order_version_check() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM medication_order_versions v WHERE v.tenant_id = NEW.tenant_id AND v.order_id = NEW.order_id AND v.version = NEW.current_version AND v.status = NEW.status) THEN
  RAISE EXCEPTION 'the order head needs its version row' USING ERRCODE = '23514';
 END IF;
 RETURN NULL;
END
$guard$;
CREATE CONSTRAINT TRIGGER medication_order_version_check AFTER INSERT OR UPDATE ON medication_orders DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION medication_order_version_check();
