-- SYNQORIA V035 (M25 only, additive): patient-transfer proofs required before a patient trip may be HANDED_OVER.
-- Proofs are issued by an independent consent / receiving-facility system (the runtime role can only SELECT them).
-- Only opaque external references are stored: no patient identifier, no consent text, no clinical data.
BEGIN;
ALTER TABLE synqoria_operations.transport_assignments
 ADD COLUMN transfer_kind varchar(12) NOT NULL DEFAULT 'PATIENT' CHECK(transfer_kind IN('PATIENT','NON_PATIENT'));
CREATE FUNCTION synqoria_operations.m25_transfer_kind_immutable() RETURNS trigger LANGUAGE plpgsql AS $f$
BEGIN
 IF NEW.transfer_kind IS DISTINCT FROM OLD.transfer_kind THEN RAISE EXCEPTION 'transfer_kind is set once at ASSIGN' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $f$;
CREATE TRIGGER m25_transfer_kind_immutable BEFORE UPDATE ON synqoria_operations.transport_assignments
 FOR EACH ROW EXECUTE FUNCTION synqoria_operations.m25_transfer_kind_immutable();
CREATE TABLE synqoria_operations.transport_transfer_proofs(
 proof_id uuid PRIMARY KEY,
 cell_id uuid NOT NULL, facility_id uuid NOT NULL, trip_ref uuid NOT NULL,
 proof_kind varchar(40) NOT NULL CHECK(proof_kind IN('PATIENT_TRANSFER_CONSENT','RECEIVING_FACILITY_ACCEPTANCE')),
 expected_version bigint NOT NULL CHECK(expected_version>=1),
 external_ref varchar(160) NOT NULL CHECK(external_ref<>''),
 issuer_ref varchar(160) NOT NULL CHECK(issuer_ref<>''),
 approver_id uuid NOT NULL,
 valid_from timestamptz NOT NULL, valid_until timestamptz NOT NULL,
 revoked_at timestamptz,
 digest_sha256 char(64) NOT NULL CHECK(digest_sha256 ~ '^[0-9a-f]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(valid_until>valid_from),
 FOREIGN KEY(cell_id,facility_id,trip_ref) REFERENCES synqoria_operations.items(cell_id,facility_id,id),
 UNIQUE(cell_id,facility_id,trip_ref,proof_kind,expected_version,external_ref)
);
ALTER TABLE synqoria_operations.transport_transfer_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE synqoria_operations.transport_transfer_proofs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON synqoria_operations.transport_transfer_proofs FROM PUBLIC;
CREATE POLICY m25_scoped_read ON synqoria_operations.transport_transfer_proofs FOR SELECT TO synqoria_operations_runtime
 USING (cell_id=NULLIF(current_setting('synqoria.cell',true),'')::uuid AND facility_id=NULLIF(current_setting('synqoria.facility',true),'')::uuid);
GRANT SELECT ON synqoria_operations.transport_transfer_proofs TO synqoria_operations_runtime;
COMMIT;
