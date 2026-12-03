-- MEDICURIA V091 - M11 laboratory orders (FHIR R4 ServiceRequest shape) and specimens (FHIR R4 Specimen shape) with positive specimen identification
-- (ISO 15189 / CLSI GP33 style: two distinct patient identifiers at the bedside AND the collector reading the label accession back; the receiving
-- bench reads it back again). Additive, authority-free (grants and policies in db/runtime-authority/R091). GATED BUILD, disabled by default.
-- No test, priority meaning, specimen type or container vocabulary is authored here: codes are shape-checked; meaning is M30 / reviewer-owned configuration.
-- 'priority' uses the FHIR request-priority code names purely as workflow labels; this schema attaches no timing or acuity to them.

CREATE FUNCTION lab_distinct_count(items text[]) RETURNS integer LANGUAGE sql IMMUTABLE PARALLEL SAFE
 AS $$ SELECT count(DISTINCT x)::integer FROM unnest(items) AS x $$;

CREATE TABLE lab_orders (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 order_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 encounter_id uuid NOT NULL,
 ordering_clinician_id uuid NOT NULL,
 priority text NOT NULL CHECK (priority IN ('ROUTINE','URGENT','ASAP','STAT')),
 indication text CHECK (indication IS NULL OR length(btrim(indication)) BETWEEN 1 AND 300),
 collection_constraints text CHECK (collection_constraints IS NULL OR length(btrim(collection_constraints)) BETWEEN 1 AND 300),
 status text NOT NULL CHECK (status IN ('REQUESTED','ACCEPTED','COLLECTED','RECEIVED','PROCESSED','VERIFIED','RECOLLECT_REQUIRED','CANCELLED')),
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 requested_at timestamptz NOT NULL,
 accepted_by uuid,
 accepted_at timestamptz,
 cancelled_by uuid,
 cancelled_at timestamptz,
 cancel_reason_code text CHECK (cancel_reason_code IS NULL OR cancel_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 PRIMARY KEY (tenant_id, facility_id, order_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 CHECK ((status = 'CANCELLED') = (cancelled_by IS NOT NULL AND cancelled_at IS NOT NULL AND cancel_reason_code IS NOT NULL)),
 CHECK ((accepted_by IS NULL) = (accepted_at IS NULL))
);
CREATE INDEX lab_orders_patient_idx ON lab_orders(tenant_id, patient_id, requested_at);
CREATE INDEX lab_orders_status_idx ON lab_orders(tenant_id, facility_id, status, requested_at);
ALTER TABLE lab_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_orders FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_orders FROM PUBLIC;

-- Content immutable; only the status machine moves. Never deleted.
CREATE FUNCTION lab_orders_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'laboratory orders are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.order_id,NEW.command_id,NEW.patient_id,NEW.encounter_id,NEW.ordering_clinician_id,NEW.priority,NEW.indication,NEW.collection_constraints,NEW.requested_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.order_id,OLD.command_id,OLD.patient_id,OLD.encounter_id,OLD.ordering_clinician_id,OLD.priority,OLD.indication,OLD.collection_constraints,OLD.requested_at) THEN
  RAISE EXCEPTION 'order content is immutable' USING ERRCODE = '23514';
 END IF;
 IF NEW.status = OLD.status THEN
  IF ROW(NEW.accepted_by,NEW.accepted_at,NEW.cancelled_by,NEW.cancelled_at,NEW.cancel_reason_code) IS DISTINCT FROM ROW(OLD.accepted_by,OLD.accepted_at,OLD.cancelled_by,OLD.cancelled_at,OLD.cancel_reason_code) THEN
   RAISE EXCEPTION 'order acceptance and cancellation facts are final' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('REQUESTED','ACCEPTED'),('REQUESTED','CANCELLED'),('ACCEPTED','COLLECTED'),('ACCEPTED','CANCELLED'),('COLLECTED','RECEIVED'),
   ('COLLECTED','RECOLLECT_REQUIRED'),('ACCEPTED','RECOLLECT_REQUIRED'),('RECOLLECT_REQUIRED','ACCEPTED'),('RECOLLECT_REQUIRED','COLLECTED'),('RECOLLECT_REQUIRED','CANCELLED'),('RECEIVED','PROCESSED'),('PROCESSED','VERIFIED'))) THEN
  RAISE EXCEPTION 'invalid order transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'order version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.accepted_by IS NOT NULL AND ROW(NEW.accepted_by,NEW.accepted_at) IS DISTINCT FROM ROW(OLD.accepted_by,OLD.accepted_at) THEN
  RAISE EXCEPTION 'order acceptance facts are final' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_orders_guard BEFORE UPDATE OR DELETE ON lab_orders FOR EACH ROW EXECUTE FUNCTION lab_orders_guard();

CREATE TABLE lab_order_items (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 order_id uuid NOT NULL,
 test_code text NOT NULL CHECK (test_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 test_config_id uuid NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, item_id),
 UNIQUE (tenant_id, facility_id, order_id, test_code),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, facility_id, test_config_id) REFERENCES lab_config_versions(tenant_id, facility_id, config_id)
);
ALTER TABLE lab_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_order_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_order_items FROM PUBLIC;
CREATE FUNCTION lab_order_items_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
DECLARE kind text; code text; st text;
BEGIN
 IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'order items are immutable' USING ERRCODE = '23514'; END IF;
 -- an item may only pin an ACTIVE or RETIRED-after-activation TEST configuration row for exactly that test code
 SELECT config_kind, c.test_code, c.status INTO kind, code, st FROM lab_config_versions c
  WHERE c.tenant_id = NEW.tenant_id AND c.facility_id = NEW.facility_id AND c.config_id = NEW.test_config_id;
 IF kind IS DISTINCT FROM 'TEST' OR code IS DISTINCT FROM NEW.test_code OR st NOT IN ('ACTIVE','RETIRED') THEN
  RAISE EXCEPTION 'an order item must pin the reviewed TEST configuration of its test' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_order_items_guard BEFORE INSERT OR UPDATE OR DELETE ON lab_order_items FOR EACH ROW EXECUTE FUNCTION lab_order_items_guard();

CREATE TABLE lab_specimens (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 specimen_id uuid NOT NULL,
 order_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 accession_no text NOT NULL CHECK (accession_no ~ '^LAB[A-HJ-NP-Z2-9]{10}$'),
 specimen_type_code text NOT NULL CHECK (specimen_type_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 replaces_specimen_id uuid,
 status text NOT NULL CHECK (status IN ('AWAITING_COLLECTION','COLLECTED','RECEIVED','REJECTED')),
 version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL,
 container_code text CHECK (container_code IS NULL OR container_code ~ '^[A-Za-z0-9][A-Za-z0-9._:\-]{0,63}$'),
 collected_by uuid,
 collected_at timestamptz,
 identifiers_verified text[] CHECK (identifiers_verified IS NULL OR (cardinality(identifiers_verified) BETWEEN 2 AND 6 AND lab_distinct_count(identifiers_verified) = cardinality(identifiers_verified))),
 collect_label_readback text,
 received_by uuid,
 received_at timestamptz,
 receive_label_readback text,
 condition_acceptable boolean,
 rejected_by uuid,
 rejected_at timestamptz,
 reject_reason_code text CHECK (reject_reason_code IS NULL OR reject_reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 reject_config_id uuid,
 reject_note text CHECK (reject_note IS NULL OR length(btrim(reject_note)) BETWEEN 1 AND 300),
 PRIMARY KEY (tenant_id, facility_id, specimen_id),
 UNIQUE (tenant_id, facility_id, specimen_id, order_id),
 UNIQUE (tenant_id, facility_id, accession_no),
 FOREIGN KEY (tenant_id, facility_id, order_id) REFERENCES lab_orders(tenant_id, facility_id, order_id),
 FOREIGN KEY (tenant_id, patient_id) REFERENCES patient_master_index(tenant_id, patient_id),
 FOREIGN KEY (tenant_id, facility_id, replaces_specimen_id) REFERENCES lab_specimens(tenant_id, facility_id, specimen_id),
 FOREIGN KEY (tenant_id, facility_id, reject_config_id) REFERENCES lab_config_versions(tenant_id, facility_id, config_id),
 -- positive identification facts are present exactly when the specimen has passed that stage
 CHECK ((status = 'AWAITING_COLLECTION') = (collected_by IS NULL AND collected_at IS NULL AND identifiers_verified IS NULL AND collect_label_readback IS NULL AND container_code IS NULL)),
 CHECK (status = 'AWAITING_COLLECTION' OR (collected_by IS NOT NULL AND collected_at IS NOT NULL AND identifiers_verified IS NOT NULL AND container_code IS NOT NULL AND collect_label_readback = accession_no)),
 CHECK ((status = 'RECEIVED') = (received_by IS NOT NULL AND received_at IS NOT NULL)),
 CHECK (status <> 'RECEIVED' OR (receive_label_readback = accession_no AND condition_acceptable IS TRUE)),
 CHECK ((status = 'REJECTED') = (rejected_by IS NOT NULL AND rejected_at IS NOT NULL AND reject_reason_code IS NOT NULL AND reject_config_id IS NOT NULL)),
 CHECK ((status = 'RECEIVED') = (receive_label_readback IS NOT NULL AND condition_acceptable IS NOT NULL)),
 CHECK (replaces_specimen_id IS DISTINCT FROM specimen_id)
);
CREATE UNIQUE INDEX lab_specimens_one_live_per_type ON lab_specimens(tenant_id, facility_id, order_id, specimen_type_code) WHERE status IN ('AWAITING_COLLECTION','COLLECTED','RECEIVED');
CREATE UNIQUE INDEX lab_specimens_one_replacement ON lab_specimens(tenant_id, facility_id, replaces_specimen_id) WHERE replaces_specimen_id IS NOT NULL;
CREATE INDEX lab_specimens_status_idx ON lab_specimens(tenant_id, facility_id, status, created_at);
ALTER TABLE lab_specimens ENABLE ROW LEVEL SECURITY;
ALTER TABLE lab_specimens FORCE ROW LEVEL SECURITY;
REVOKE ALL ON lab_specimens FROM PUBLIC;

-- The specimen identity (accession, type, patient, order) is immutable; a stage's facts are written once, with the single legal transition into it.
-- Receipt and rejection are mutually exclusive terminal decisions of one COLLECTED specimen (the concurrency anchor for specimen receipt).
CREATE FUNCTION lab_specimens_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'specimens are never deleted' USING ERRCODE = '23514'; END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.specimen_id,NEW.order_id,NEW.patient_id,NEW.accession_no,NEW.specimen_type_code,NEW.replaces_specimen_id,NEW.created_by,NEW.created_at)
    IS DISTINCT FROM
    ROW(OLD.tenant_id,OLD.facility_id,OLD.specimen_id,OLD.order_id,OLD.patient_id,OLD.accession_no,OLD.specimen_type_code,OLD.replaces_specimen_id,OLD.created_by,OLD.created_at) THEN
  RAISE EXCEPTION 'specimen identity is immutable' USING ERRCODE = '23514';
 END IF;
 IF NOT ((OLD.status,NEW.status) IN (('AWAITING_COLLECTION','COLLECTED'),('COLLECTED','RECEIVED'),('COLLECTED','REJECTED'))) THEN
  RAISE EXCEPTION 'invalid specimen transition % -> %', OLD.status, NEW.status USING ERRCODE = '23514';
 END IF;
 IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'specimen version must advance by one' USING ERRCODE = '23514'; END IF;
 IF OLD.status <> 'AWAITING_COLLECTION' AND
    ROW(NEW.container_code,NEW.collected_by,NEW.collected_at,NEW.identifiers_verified,NEW.collect_label_readback) IS DISTINCT FROM
    ROW(OLD.container_code,OLD.collected_by,OLD.collected_at,OLD.identifiers_verified,OLD.collect_label_readback) THEN
  RAISE EXCEPTION 'collection facts are final' USING ERRCODE = '23514';
 END IF;
 RETURN NEW;
END
$guard$;
CREATE TRIGGER lab_specimens_guard BEFORE UPDATE OR DELETE ON lab_specimens FOR EACH ROW EXECUTE FUNCTION lab_specimens_guard();
