-- MEDICURIA V052 - M07 allergies, intolerances and reconciliation. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
-- Shapes follow HL7 FHIR R4 AllergyIntolerance (type, category, criticality, clinicalStatus, verificationStatus, code, reaction.manifestation/severity,
-- onset, recorder/asserter) including invariants ait-1/ait-2 (clinicalStatus is absent exactly when verificationStatus is entered-in-error).
-- Substances and manifestations are TERMINOLOGY REFERENCES only (system + code + optional version + bounded display); no vocabulary, reaction list,
-- severity scale beyond the FHIR value set, cross-reactivity or default "no known allergies" is authored here. Three assessment states stay apart:
-- NOT ASSESSED (no allergy_list_state row at all), UNKNOWN (explicit, with reason), NO_KNOWN_ALLERGIES (explicit, attributed act) and HAS_ALLERGIES (entries recorded).
-- Everything is append-only except the one head row per patient and the one-way reconciliation decision. Additive; authority-free (R052 holds grants/policies).

-- Head row: absence means NOT ASSESSED. list_version is the monotonic version emitted to consumers (M26 AllergyFeed.sourceVersion).
CREATE TABLE allergy_list_state (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 list_version bigint NOT NULL CHECK (list_version >= 1),
 assessment_state text NOT NULL CHECK (assessment_state IN ('UNKNOWN','NO_KNOWN_ALLERGIES','HAS_ALLERGIES')),
 assessment_id uuid NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT transaction_timestamp(),
 PRIMARY KEY (tenant_id, patient_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_safety_state(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);
ALTER TABLE allergy_list_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergy_list_state FORCE ROW LEVEL SECURITY;
REVOKE ALL ON allergy_list_state FROM PUBLIC;

-- Append-only assessment ledger (explicit acts and derived transitions).
CREATE TABLE allergy_assessments (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 assessment_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 kind text NOT NULL CHECK (kind IN ('UNKNOWN','NO_KNOWN_ALLERGIES','HAS_ALLERGIES')),
 basis text NOT NULL CHECK (basis IN ('EXPLICIT','RECONCILIATION','DERIVED_ENTRY_RECORDED','DERIVED_LAST_ENTRY_CLOSED')),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 source_type text NOT NULL CHECK (source_type IN ('PATIENT','CAREGIVER','CLINICIAN','EXTERNAL_RECORD','TRANSFER_DOCUMENT','SYSTEM_DERIVED')),
 source_ref text CHECK (source_ref IS NULL OR source_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,127}$'),
 supersedes_assessment_id uuid,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 list_version bigint NOT NULL CHECK (list_version >= 1),
 safety_revision bigint NOT NULL CHECK (safety_revision >= 2),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, assessment_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, supersedes_assessment_id) REFERENCES allergy_assessments(tenant_id, facility_id, assessment_id),
 CHECK (kind <> 'UNKNOWN' OR reason_code IS NOT NULL),
 CHECK ((basis LIKE 'DERIVED%') = (source_type = 'SYSTEM_DERIVED')),
 CHECK (kind <> 'NO_KNOWN_ALLERGIES' OR basis IN ('EXPLICIT','RECONCILIATION')),
 CHECK (kind <> 'HAS_ALLERGIES' OR basis IN ('DERIVED_ENTRY_RECORDED','RECONCILIATION'))
);
CREATE INDEX allergy_assessments_patient_idx ON allergy_assessments (tenant_id, patient_id, list_version);
ALTER TABLE allergy_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergy_assessments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON allergy_assessments FROM PUBLIC;

-- Immutable item versions. A correction is a new version; entered-in-error is terminal and never deletes.
CREATE TABLE allergy_intolerance_versions (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 allergy_id uuid NOT NULL,
 version integer NOT NULL CHECK (version >= 1),
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 intolerance_type text NOT NULL CHECK (intolerance_type IN ('allergy','intolerance')),
 category text CHECK (category IS NULL OR category IN ('food','medication','environment','biologic')),
 criticality text CHECK (criticality IS NULL OR criticality IN ('low','high','unable-to-assess')),
 clinical_status text CHECK (clinical_status IS NULL OR clinical_status IN ('active','inactive','resolved')),
 verification_status text NOT NULL CHECK (verification_status IN ('unconfirmed','presumed','confirmed','refuted','entered-in-error')),
 substance_system text CHECK (substance_system IS NULL OR substance_system ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,199}$'),
 substance_code text CHECK (substance_code IS NULL OR substance_code ~ '^[A-Za-z0-9][A-Za-z0-9._\-]{0,63}$'),
 substance_version text CHECK (substance_version IS NULL OR substance_version ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,63}$'),
 substance_display text CHECK (substance_display IS NULL OR length(btrim(substance_display)) BETWEEN 1 AND 200),
 substance_text text CHECK (substance_text IS NULL OR length(btrim(substance_text)) BETWEEN 1 AND 200),
 reactions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(reactions) = 'array' AND jsonb_array_length(reactions) <= 20),
 onset_on date,
 source_type text NOT NULL CHECK (source_type IN ('PATIENT','CAREGIVER','CLINICIAN','EXTERNAL_RECORD','TRANSFER_DOCUMENT')),
 source_ref text CHECK (source_ref IS NULL OR source_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,127}$'),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reconciliation_id uuid,
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 list_version bigint NOT NULL CHECK (list_version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, allergy_id, version),
 UNIQUE (tenant_id, facility_id, command_id, allergy_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 -- FHIR ait-1 / ait-2
 CHECK ((verification_status = 'entered-in-error') = (clinical_status IS NULL)),
 -- code is either a complete terminology reference or explicitly uncoded text (never both halves missing, never a half reference)
 CHECK ((substance_system IS NULL) = (substance_code IS NULL)),
 CHECK (substance_system IS NOT NULL OR substance_text IS NOT NULL),
 CHECK (substance_system IS NULL OR substance_text IS NULL),
 CHECK (substance_version IS NULL OR substance_system IS NOT NULL),
 CHECK (version > 1 OR verification_status NOT IN ('refuted','entered-in-error')),
 CHECK (version = 1 OR reason_code IS NOT NULL),
 CHECK (verification_status NOT IN ('refuted','entered-in-error') OR reason_code IS NOT NULL)
);
CREATE INDEX allergy_versions_patient_idx ON allergy_intolerance_versions (tenant_id, patient_id, allergy_id, version);
ALTER TABLE allergy_intolerance_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergy_intolerance_versions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON allergy_intolerance_versions FROM PUBLIC;

CREATE FUNCTION allergy_intolerance_versions_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE prev record;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'allergy versions are append-only; correct by adding a version' USING ERRCODE = '23514'; END IF;
 IF NEW.version > 1 THEN
  SELECT p.patient_id, p.verification_status, p.intolerance_type INTO prev
   FROM allergy_intolerance_versions p WHERE p.tenant_id = NEW.tenant_id AND p.facility_id = NEW.facility_id AND p.allergy_id = NEW.allergy_id AND p.version = NEW.version - 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'allergy versions are consecutive' USING ERRCODE = '23514'; END IF;
  IF prev.patient_id <> NEW.patient_id THEN RAISE EXCEPTION 'an allergy cannot move between patients' USING ERRCODE = '23514'; END IF;
  IF prev.verification_status = 'entered-in-error' THEN RAISE EXCEPTION 'entered-in-error is terminal' USING ERRCODE = '23514'; END IF;
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER allergy_intolerance_versions_guard BEFORE INSERT OR UPDATE OR DELETE ON allergy_intolerance_versions FOR EACH ROW EXECUTE FUNCTION allergy_intolerance_versions_guard();

CREATE FUNCTION allergy_assessments_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'allergy assessments are append-only' USING ERRCODE = '23514'; END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER allergy_assessments_guard BEFORE INSERT OR UPDATE OR DELETE ON allergy_assessments FOR EACH ROW EXECUTE FUNCTION allergy_assessments_guard();

-- Head row: version moves by exactly 1, never deleted.
CREATE FUNCTION allergy_list_state_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'the allergy list head is never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.list_version <> 1 THEN RAISE EXCEPTION 'the allergy list starts at version 1' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.patient_id) IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.patient_id) THEN
  RAISE EXCEPTION 'allergy list identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.list_version <> OLD.list_version + 1 THEN RAISE EXCEPTION 'allergy list_version advances by exactly 1' USING ERRCODE = '23514'; END IF;
 NEW.updated_at := transaction_timestamp();
 RETURN NEW;
END
$guard$;
CREATE TRIGGER allergy_list_state_guard BEFORE INSERT OR UPDATE OR DELETE ON allergy_list_state FOR EACH ROW EXECUTE FUNCTION allergy_list_state_guard();

-- Invariant checked at commit: "no known allergies" can never stand while a live (clinicalStatus active, not refuted) entry exists, whichever write order was used;
-- and the head must point at an existing assessment of the same state.
CREATE FUNCTION allergy_nka_invariant() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE pid uuid; tid uuid; state text;
BEGIN
 IF TG_TABLE_NAME = 'allergy_list_state' THEN tid := NEW.tenant_id; pid := NEW.patient_id; state := NEW.assessment_state;
 ELSE tid := NEW.tenant_id; pid := NEW.patient_id; SELECT s.assessment_state INTO state FROM allergy_list_state s WHERE s.tenant_id = tid AND s.patient_id = pid; END IF;
 IF state = 'NO_KNOWN_ALLERGIES' AND EXISTS (
   SELECT 1 FROM allergy_intolerance_versions v
   WHERE v.tenant_id = tid AND v.patient_id = pid AND v.clinical_status = 'active' AND v.verification_status <> 'refuted'
     AND v.version = (SELECT max(m.version) FROM allergy_intolerance_versions m WHERE m.tenant_id = v.tenant_id AND m.facility_id = v.facility_id AND m.allergy_id = v.allergy_id)) THEN
  RAISE EXCEPTION 'no-known-allergies cannot coexist with a live allergy entry' USING ERRCODE = '23514';
 END IF;
 IF TG_TABLE_NAME = 'allergy_list_state' THEN
  IF NOT EXISTS (
    SELECT 1 FROM allergy_assessments a WHERE a.tenant_id = NEW.tenant_id AND a.patient_id = NEW.patient_id
      AND a.assessment_id = NEW.assessment_id AND a.kind = NEW.assessment_state AND a.list_version <= NEW.list_version) THEN
   RAISE EXCEPTION 'the allergy list head needs a matching assessment row' USING ERRCODE = '23514';
  END IF;
 END IF;
 RETURN NULL;
END
$guard$;
CREATE CONSTRAINT TRIGGER allergy_list_state_invariant AFTER INSERT OR UPDATE ON allergy_list_state DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION allergy_nka_invariant();
CREATE CONSTRAINT TRIGGER allergy_versions_invariant AFTER INSERT ON allergy_intolerance_versions DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION allergy_nka_invariant();

-- Reconciliation (maker-checker). The maker submits; a DIFFERENT actor confirms or rejects (checked here as well as in the service).
CREATE TABLE allergy_reconciliations (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reconciliation_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 context_type text NOT NULL CHECK (context_type IN ('ADMISSION','TRANSFER','DISCHARGE')),
 context_ref uuid,
 basis_list_version bigint NOT NULL CHECK (basis_list_version >= 0),
 basis_safety_revision bigint NOT NULL CHECK (basis_safety_revision >= 1),
 declared_state text NOT NULL CHECK (declared_state IN ('UNKNOWN','NO_KNOWN_ALLERGIES','HAS_ALLERGIES')),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 source_type text NOT NULL CHECK (source_type IN ('PATIENT','CAREGIVER','CLINICIAN','EXTERNAL_RECORD','TRANSFER_DOCUMENT')),
 source_ref text CHECK (source_ref IS NULL OR source_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{0,127}$'),
 status text NOT NULL CHECK (status IN ('SUBMITTED','CONFIRMED','REJECTED','CANCELLED')),
 prepared_by uuid NOT NULL,
 prepared_at timestamptz NOT NULL,
 decided_by uuid,
 decided_at timestamptz,
 decision_command_id uuid,
 decision_reason_code text CHECK (decision_reason_code IS NULL OR decision_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 applied_list_version bigint CHECK (applied_list_version IS NULL OR applied_list_version >= 1),
 authorization_ref text NOT NULL CHECK (authorization_ref ~ '^[A-Za-z0-9][A-Za-z0-9:/_.\-]{5,255}$'),
 PRIMARY KEY (tenant_id, facility_id, reconciliation_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK (declared_state <> 'UNKNOWN' OR reason_code IS NOT NULL),
 CHECK ((status = 'SUBMITTED') = (decided_by IS NULL AND decided_at IS NULL AND decision_command_id IS NULL)),
 CHECK (status NOT IN ('CONFIRMED','REJECTED') OR decided_by <> prepared_by),
 CHECK ((status = 'CONFIRMED') = (applied_list_version IS NOT NULL)),
 CHECK (status <> 'REJECTED' OR decision_reason_code IS NOT NULL)
);
-- At most one open reconciliation per patient and context.
CREATE UNIQUE INDEX allergy_reconciliation_one_open ON allergy_reconciliations (tenant_id, patient_id, context_type, COALESCE(context_ref, '00000000-0000-0000-0000-000000000000'::uuid)) WHERE status = 'SUBMITTED';
CREATE INDEX allergy_reconciliation_patient_idx ON allergy_reconciliations (tenant_id, patient_id, prepared_at);
ALTER TABLE allergy_reconciliations ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergy_reconciliations FORCE ROW LEVEL SECURITY;
REVOKE ALL ON allergy_reconciliations FROM PUBLIC;

CREATE TABLE allergy_reconciliation_lines (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 reconciliation_id uuid NOT NULL,
 line_no integer NOT NULL CHECK (line_no BETWEEN 1 AND 100),
 allergy_id uuid,
 observed_version integer CHECK (observed_version IS NULL OR observed_version >= 1),
 disposition text NOT NULL CHECK (disposition IN ('CONFIRM_CURRENT','RESOLVE','REFUTE','ENTER_IN_ERROR','ADD_INCOMING')),
 reason_code text CHECK (reason_code IS NULL OR reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 incoming jsonb CHECK (incoming IS NULL OR jsonb_typeof(incoming) = 'object'),
 PRIMARY KEY (tenant_id, facility_id, reconciliation_id, line_no),
 FOREIGN KEY (tenant_id, facility_id, reconciliation_id) REFERENCES allergy_reconciliations(tenant_id, facility_id, reconciliation_id),
 CHECK ((disposition = 'ADD_INCOMING') = (incoming IS NOT NULL)),
 CHECK ((disposition = 'ADD_INCOMING') = (allergy_id IS NULL AND observed_version IS NULL)),
 CHECK (disposition IN ('CONFIRM_CURRENT','RESOLVE','ADD_INCOMING') OR reason_code IS NOT NULL)
);
ALTER TABLE allergy_reconciliation_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE allergy_reconciliation_lines FORCE ROW LEVEL SECURITY;
REVOKE ALL ON allergy_reconciliation_lines FROM PUBLIC;

-- Lines are immutable and may only be written while the reconciliation is still open.
CREATE FUNCTION allergy_reconciliation_lines_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'reconciliation lines are append-only' USING ERRCODE = '23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM allergy_reconciliations r WHERE r.tenant_id = NEW.tenant_id AND r.facility_id = NEW.facility_id AND r.reconciliation_id = NEW.reconciliation_id AND r.status = 'SUBMITTED') THEN
  RAISE EXCEPTION 'lines can only be added to an open reconciliation' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER allergy_reconciliation_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON allergy_reconciliation_lines FOR EACH ROW EXECUTE FUNCTION allergy_reconciliation_lines_guard();

-- Header: content immutable; only the one-way decision (SUBMITTED -> CONFIRMED | REJECTED | CANCELLED) may be recorded, once.
CREATE FUNCTION allergy_reconciliations_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'reconciliations are never deleted' USING ERRCODE = '23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a reconciliation is submitted first' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status <> 'SUBMITTED' THEN RAISE EXCEPTION 'a decided reconciliation is final' USING ERRCODE = '23514'; END IF;
 IF NEW.status = 'SUBMITTED' THEN RAISE EXCEPTION 'a reconciliation is decided exactly once' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.reconciliation_id,NEW.command_id,NEW.patient_id,NEW.context_type,NEW.context_ref,NEW.basis_list_version,NEW.basis_safety_revision,NEW.declared_state,NEW.reason_code,NEW.source_type,NEW.source_ref,NEW.prepared_by,NEW.prepared_at,NEW.authorization_ref)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.reconciliation_id,OLD.command_id,OLD.patient_id,OLD.context_type,OLD.context_ref,OLD.basis_list_version,OLD.basis_safety_revision,OLD.declared_state,OLD.reason_code,OLD.source_type,OLD.source_ref,OLD.prepared_by,OLD.prepared_at,OLD.authorization_ref) THEN
  RAISE EXCEPTION 'reconciliation content is immutable' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER allergy_reconciliations_guard BEFORE INSERT OR UPDATE OR DELETE ON allergy_reconciliations FOR EACH ROW EXECUTE FUNCTION allergy_reconciliations_guard();
