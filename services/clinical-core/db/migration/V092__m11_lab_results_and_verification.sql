-- MEDICURIA V092 - M11 laboratory results (FHIR R4 Observation shape) and the two-step result verification ledger (ISO 15189 5.9 / 7.4 style: the person who
-- ENTERED a result is never the person who VERIFIES it, and the verifier must hold a current qualification). Additive, authority-free (R092 carries the grants).
-- GATED BUILD, disabled by default.
--
-- NEVER INFER: 'interpretation' is NULL (= not evaluated) unless an ACTIVE governed REFERENCE_INTERVAL / CRITICAL_LIMIT row (V090) was matched by exact
-- test + analyte + unit at entry time and is pinned here by id. WITHIN_REFERENCE / OUTSIDE_REFERENCE / CRITICAL_* cannot exist without the pinned policy
-- (CHECK), so with empty configuration every result is raw and unflagged, also through direct SQL.
-- SEPARATION OF DUTIES IN THE DATABASE: CHECK (verified_by <> entered_by) on the result, and a BEFORE INSERT trigger on the verification ledger that compares
-- the verifier with the recorded enterer and with the M05 professional-authority registry (privilege LAB_RESULT_VERIFIER; the registry ships empty, so
-- with no grant nobody can verify: fail closed).

CREATE TABLE lab_results (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 result_id uuid NOT NULL,
 command_id uuid NOT NULL,
 order_id uuid NOT NULL,
 specimen_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 test_code text NOT NULL CHECK (test_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 analyte_code text NOT NULL CHECK (analyte_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 value_kind text NOT NULL CHECK (value_kind IN ('QUANTITY','TEXT')),
 value_numeric numeric,
 value_text text CHECK (value_text IS NULL OR length(btrim(value_text)) BETWEEN 1 AND 500),
 unit text CHECK (unit IS NULL OR unit ~ '^[^[:space:]]{1,64}$'),
 method_code text CHECK (method_code IS NULL OR method_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 observed_at timestamptz NOT NULL,
 source text NOT NULL CHECK (source IN ('MANUAL_ENTRY','INBOUND_SUBMISSION')),
 source_system text CHECK (source_system IS NULL OR source_system ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{2,63}$'),
 source_message_id text CHECK (source_message_id IS NULL OR source_message_id ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,127}$'),
 payload_digest text NOT NULL CHECK (payload_digest ~ '^[0-9a-f]{64}$'),
 reference_policy_id uuid,
 critical_policy_id uuid,
 interpretation text CHECK (interpretation IS NULL OR interpretation IN ('WITHIN_REFERENCE','OUTSIDE_REFERENCE','CRITICAL_LOW','CRITICAL_HIGH')),
 status text NOT NULL CHECK (status IN ('ENTERED','VERIFIED','RETURNED','SUPERSEDED','AMENDED')),
 supersedes_id uuid,
 amends_result_id uuid,
 amendment_reason_code text CHECK (amendment_reason_code IS NULL OR amendment_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 entered_by uuid NOT NULL,
 entered_at timestamptz NOT NULL,
 verified_by uuid,
 verified_at timestamptz,
 closed_by uuid,
 closed_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, result_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, source_system, source_message_id),
 FOREIGN KEY (tenant_id, facility_id, specimen_id, order_id) REFERENCES lab_specimens(tenant_id, facility_id, specimen_id, order_id),
 FOREIGN KEY (tenant_id, facility_id, order_id, test_code) REFERENCES lab_order_items(tenant_id, facility_id, order_id, test_code),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, reference_policy_id) REFERENCES lab_config_versions(tenant_id, facility_id, config_id),
 FOREIGN KEY (tenant_id, facility_id, critical_policy_id) REFERENCES lab_config_versions(tenant_id, facility_id, config_id),
 FOREIGN KEY (tenant_id, facility_id, supersedes_id) REFERENCES lab_results(tenant_id, facility_id, result_id),
 FOREIGN KEY (tenant_id, facility_id, amends_result_id) REFERENCES lab_results(tenant_id, facility_id, result_id),
 CHECK ((value_kind = 'QUANTITY') = (value_numeric IS NOT NULL AND unit IS NOT NULL AND value_text IS NULL)),
 CHECK ((value_kind = 'TEXT') = (value_text IS NOT NULL AND value_numeric IS NULL AND unit IS NULL)),
 CHECK ((source = 'INBOUND_SUBMISSION') = (source_system IS NOT NULL AND source_message_id IS NOT NULL)),
 -- never infer: a flag exists only with the governed policy that produced it
 CHECK (interpretation IS NULL OR value_kind = 'QUANTITY'),
 CHECK (interpretation NOT IN ('WITHIN_REFERENCE','OUTSIDE_REFERENCE') OR reference_policy_id IS NOT NULL),
 CHECK (interpretation NOT IN ('CRITICAL_LOW','CRITICAL_HIGH') OR critical_policy_id IS NOT NULL),
 -- two-step verification: the verifier is a different person than the enterer
 CHECK (verified_by IS NULL OR verified_by <> entered_by),
 CHECK ((status IN ('VERIFIED','AMENDED')) = (verified_by IS NOT NULL AND verified_at IS NOT NULL)),
 CHECK ((status IN ('RETURNED','SUPERSEDED','AMENDED')) = (closed_by IS NOT NULL AND closed_at IS NOT NULL)),
 CHECK ((amends_result_id IS NULL) = (amendment_reason_code IS NULL)),
 CHECK (supersedes_id IS DISTINCT FROM result_id AND amends_result_id IS DISTINCT FROM result_id),
 CHECK (supersedes_id IS NULL OR amends_result_id IS NULL)
);
-- one live (entered or verified) result per specimen + test + analyte; a correction supersedes, an amendment replaces a verified one only once verified
CREATE UNIQUE INDEX lab_results_one_entered ON lab_results(tenant_id, facility_id, specimen_id, test_code, analyte_code) WHERE status = 'ENTERED';
-- a VERIFIED amendment briefly coexists with the original it replaces (the original is closed AMENDED in the same transaction)
CREATE UNIQUE INDEX lab_results_one_verified ON lab_results(tenant_id, facility_id, specimen_id, test_code, analyte_code) WHERE status = 'VERIFIED' AND amends_result_id IS NULL;
CREATE UNIQUE INDEX lab_results_one_amendment ON lab_results(tenant_id, facility_id, amends_result_id) WHERE amends_result_id IS NOT NULL AND status IN ('ENTERED','VERIFIED');
CREATE INDEX lab_results_order_idx ON lab_results(tenant_id, facility_id, order_id, status);
CREATE INDEX lab_results_patient_idx ON lab_results(tenant_id, patient_id, entered_at);
ALTER TABLE lab_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_results FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_results FROM PUBLIC;

CREATE TABLE lab_result_verifications (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 verification_id uuid NOT NULL,
 command_id uuid NOT NULL,
 result_id uuid NOT NULL,
 decision text NOT NULL CHECK (decision IN ('VERIFIED','RETURNED')),
 verifier_id uuid NOT NULL,
 note text CHECK (note IS NULL OR length(btrim(note)) BETWEEN 1 AND 300),
 verified_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, verification_id),
 UNIQUE (tenant_id, facility_id, command_id),
 UNIQUE (tenant_id, facility_id, result_id),
 FOREIGN KEY (tenant_id, facility_id, result_id) REFERENCES lab_results(tenant_id, facility_id, result_id),
 CHECK (decision <> 'RETURNED' OR note IS NOT NULL)
);
ALTER TABLE lab_result_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_result_verifications FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_result_verifications FROM PUBLIC;

CREATE FUNCTION lab_result_verifications_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE enterer uuid; st text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'verification decisions are append-only' USING ERRCODE = '23514'; END IF;
 SELECT entered_by, status INTO enterer, st FROM lab_results
  WHERE tenant_id = NEW.tenant_id AND facility_id = NEW.facility_id AND result_id = NEW.result_id;
 IF st IS DISTINCT FROM 'ENTERED' THEN RAISE EXCEPTION 'only an ENTERED result can be verified or returned' USING ERRCODE = '23514'; END IF;
 IF enterer = NEW.verifier_id THEN RAISE EXCEPTION 'separation of duties: the person who entered a result cannot verify it' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM professional_authority_grants g
   WHERE g.tenant_id = NEW.tenant_id AND g.facility_id = NEW.facility_id AND g.practitioner_id = NEW.verifier_id AND g.privilege_code = 'LAB_RESULT_VERIFIER'
     AND g.revoked_at IS NULL AND g.valid_from <= transaction_timestamp() AND (g.valid_until IS NULL OR g.valid_until > transaction_timestamp())) THEN
  RAISE EXCEPTION 'the verifier holds no current LAB_RESULT_VERIFIER qualification' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_result_verifications_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_result_verifications FOR EACH ROW EXECUTE FUNCTION lab_result_verifications_guard();

-- Result content is immutable. Only: ENTERED -> VERIFIED / RETURNED (a matching verification decision by the same person must exist), ENTERED -> SUPERSEDED
-- (a correction before verification), VERIFIED -> AMENDED (only once a VERIFIED amendment of it exists). Nothing is deleted.
CREATE FUNCTION lab_results_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'results are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.result_id,NEW.command_id,NEW.order_id,NEW.specimen_id,NEW.patient_id,NEW.test_code,NEW.analyte_code,NEW.value_kind,NEW.value_numeric,NEW.value_text,NEW.unit,NEW.method_code,NEW.observed_at,NEW.source,NEW.source_system,NEW.source_message_id,NEW.payload_digest,NEW.reference_policy_id,NEW.critical_policy_id,NEW.interpretation,NEW.supersedes_id,NEW.amends_result_id,NEW.amendment_reason_code,NEW.entered_by,NEW.entered_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.result_id,OLD.command_id,OLD.order_id,OLD.specimen_id,OLD.patient_id,OLD.test_code,OLD.analyte_code,OLD.value_kind,OLD.value_numeric,OLD.value_text,OLD.unit,OLD.method_code,OLD.observed_at,OLD.source,OLD.source_system,OLD.source_message_id,OLD.payload_digest,OLD.reference_policy_id,OLD.critical_policy_id,OLD.interpretation,OLD.supersedes_id,OLD.amends_result_id,OLD.amendment_reason_code,OLD.entered_by,OLD.entered_at) THEN
  RAISE EXCEPTION 'result content is immutable; supersede or amend it' USING ERRCODE = '23514';
 END IF;
 IF OLD.status = 'ENTERED' AND NEW.status = 'VERIFIED' THEN
  IF NOT EXISTS (SELECT 1 FROM lab_result_verifications v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.result_id = NEW.result_id
      AND v.decision = 'VERIFIED' AND v.verifier_id = NEW.verified_by) THEN
   RAISE EXCEPTION 'a result is verified only through a recorded verification decision of the same person' USING ERRCODE = '23514';
  END IF;
 ELSIF OLD.status = 'ENTERED' AND NEW.status = 'RETURNED' THEN
  IF NOT EXISTS (SELECT 1 FROM lab_result_verifications v WHERE v.tenant_id = NEW.tenant_id AND v.facility_id = NEW.facility_id AND v.result_id = NEW.result_id
      AND v.decision = 'RETURNED' AND v.verifier_id = NEW.closed_by) THEN
   RAISE EXCEPTION 'a result is returned only through a recorded verification decision of the same person' USING ERRCODE = '23514';
  END IF;
 ELSIF OLD.status = 'ENTERED' AND NEW.status = 'SUPERSEDED' THEN
  NULL;
 ELSIF OLD.status = 'VERIFIED' AND NEW.status = 'AMENDED' THEN
  IF NOT EXISTS (SELECT 1 FROM lab_results a WHERE a.tenant_id = NEW.tenant_id AND a.facility_id = NEW.facility_id AND a.amends_result_id = NEW.result_id AND a.status = 'VERIFIED') THEN
   RAISE EXCEPTION 'a verified result is amended only after its verified amendment exists' USING ERRCODE = '23514';
  END IF;
  IF ROW(NEW.verified_by,NEW.verified_at) IS DISTINCT FROM ROW(OLD.verified_by,OLD.verified_at) THEN
   RAISE EXCEPTION 'the verification facts are final' USING ERRCODE = '23514';
  END IF;
 ELSE
  RAISE EXCEPTION 'invalid result transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_results_guard BEFORE UPDATE OR DELETE ON lab_results FOR EACH ROW EXECUTE FUNCTION lab_results_guard();

-- Entry guard: results are accepted only for a RECEIVED specimen of the same order/patient, and only an ENTERED status may be inserted.
CREATE FUNCTION lab_results_entry_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE sp_status text; sp_patient uuid; sp_type text; item_type text;
BEGIN
 IF NEW.status <> 'ENTERED' OR NEW.verified_by IS NOT NULL THEN RAISE EXCEPTION 'a result is inserted as ENTERED only' USING ERRCODE = '23514'; END IF;
 SELECT s.status, s.patient_id, s.specimen_type_code INTO sp_status, sp_patient, sp_type FROM lab_specimens s
  WHERE s.tenant_id = NEW.tenant_id AND s.facility_id = NEW.facility_id AND s.specimen_id = NEW.specimen_id;
 IF sp_status IS DISTINCT FROM 'RECEIVED' OR sp_patient IS DISTINCT FROM NEW.patient_id THEN
  RAISE EXCEPTION 'results require a RECEIVED specimen of the same patient' USING ERRCODE = '23514';
 END IF;
 SELECT c.specimen_type_code INTO item_type FROM lab_order_items i JOIN lab_config_versions c
   ON c.tenant_id = i.tenant_id AND c.facility_id = i.facility_id AND c.config_id = i.test_config_id
  WHERE i.tenant_id = NEW.tenant_id AND i.facility_id = NEW.facility_id AND i.order_id = NEW.order_id AND i.test_code = NEW.test_code;
 IF item_type IS DISTINCT FROM sp_type THEN RAISE EXCEPTION 'the specimen type does not match the ordered test' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_results_entry_guard BEFORE INSERT ON lab_results FOR EACH ROW EXECUTE FUNCTION lab_results_entry_guard();
