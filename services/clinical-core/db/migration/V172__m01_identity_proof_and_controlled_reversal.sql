-- Medicuria V172 - M01 local identity proofs, reasons for provisional identities, and controlled merge reversal. Forward-only; earlier migrations are not edited.
-- Authority-free (no GRANT / CREATE POLICY): the runtime policies and grants live in db/runtime-authority/R172.
-- Nothing here moves, rewrites or deletes a clinical or signed record. Rollback while the new tables are empty, in one transaction: drop the four tables, the two functions
-- and the three unmerge columns, restore the V140 event checks, and restore the two V153 outbox indexes (they cannot be built once a rejected reversal was proposed again).

-- A proposal, a rejection, a proof and an attribution do not change the patient revision, so these events are unique per command, as V153 made merge proposals.
-- This is what stopped a rejected merge reversal from being proposed again.
CREATE UNIQUE INDEX clinical_outbox_one_per_revision_v172 ON clinical_outbox
 (tenant_id, facility_id, aggregate_type, aggregate_id, aggregate_revision, event_type) WHERE event_type NOT IN
 ('patient.merge.requested','patient.merge.rejected','patient.unmerge.requested','patient.unmerge.rejected','patient.identity.proof_issued','patient.provisional.reason_recorded',
  'patient.record.attribution_proposed','patient.record.attribution_approved','patient.record.attribution_rejected');
CREATE UNIQUE INDEX clinical_outbox_one_per_command_v172 ON clinical_outbox
 (tenant_id, facility_id, event_type, correlation_id) WHERE event_type IN
 ('patient.merge.requested','patient.merge.rejected','patient.unmerge.requested','patient.unmerge.rejected','patient.identity.proof_issued','patient.provisional.reason_recorded',
  'patient.record.attribution_proposed','patient.record.attribution_approved','patient.record.attribution_rejected');
DROP INDEX clinical_outbox_one_per_revision_v153;
DROP INDEX clinical_outbox_merge_one_per_command_v153;

ALTER TABLE patient_identity_events DROP CONSTRAINT patient_identity_events_kind_v140;
ALTER TABLE patient_identity_events DROP CONSTRAINT patient_identity_events_evidence_v140;
ALTER TABLE patient_identity_events DROP CONSTRAINT patient_identity_events_related_v140;
ALTER TABLE patient_identity_events ADD CONSTRAINT patient_identity_events_kind_v172 CHECK (event_kind IN ('DEMOGRAPHICS_UPDATED','DEMOGRAPHICS_CORRECTED','IDENTITY_VERIFIED',
 'MERGE_REQUESTED','MERGE_APPROVED','MERGE_REJECTED','UNMERGE_REQUESTED','UNMERGE_APPROVED','UNMERGE_REJECTED','IDENTITY_PROOF_ISSUED','PROVISIONAL_REASON_RECORDED',
 'ATTRIBUTION_PROPOSED','ATTRIBUTION_APPROVED','ATTRIBUTION_REJECTED'));
ALTER TABLE patient_identity_events ADD CONSTRAINT patient_identity_events_evidence_v172 CHECK (event_kind NOT IN
 ('IDENTITY_VERIFIED','MERGE_REQUESTED','UNMERGE_REQUESTED','ATTRIBUTION_PROPOSED') OR evidence_ref IS NOT NULL);
ALTER TABLE patient_identity_events ADD CONSTRAINT patient_identity_events_related_v172 CHECK (event_kind='PROVISIONAL_REASON_RECORDED' OR (event_kind IN
 ('MERGE_REQUESTED','MERGE_APPROVED','MERGE_REJECTED','UNMERGE_REQUESTED','UNMERGE_APPROVED','UNMERGE_REJECTED','ATTRIBUTION_PROPOSED','ATTRIBUTION_APPROVED','ATTRIBUTION_REJECTED'))
 = (related_patient_id IS NOT NULL));

-- Why an identity is provisional. It is reconciled when the patient is later VERIFIED or MERGED; the reason itself never changes.
CREATE TABLE patient_provisional_reasons (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 reason text NOT NULL CHECK (reason IN ('NEWBORN','UNIDENTIFIED','UNDOCUMENTED')),
 mother_patient_id uuid,
 note_ref text CHECK (note_ref IS NULL OR note_ref ~ '^[A-Za-z0-9:._/-]{8,200}$'),
 recorded_by uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, patient_id),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 FOREIGN KEY (tenant_id, mother_patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 CHECK (mother_patient_id IS NULL OR (reason='NEWBORN' AND mother_patient_id<>patient_id))
);

-- Facility settings for identity proofs, edited by an administrator on M01-S06. Each change is a new version, so the table is its own audit trail; the highest version applies at once.
-- Without a row the documented defaults of IdentityProofSettings apply. The bounds are safety ceilings, not hospital choices.
CREATE TABLE patient_identity_proof_settings (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 version bigint NOT NULL CHECK (version > 0),
 command_id uuid NOT NULL,
 verified_days integer NOT NULL CHECK (verified_days BETWEEN 1 AND 365),
 provisional_days integer NOT NULL CHECK (provisional_days BETWEEN 1 AND 30),
 present_minutes integer NOT NULL CHECK (present_minutes BETWEEN 2 AND 15),
 intake_minutes integer NOT NULL CHECK (intake_minutes BETWEEN 5 AND 60),
 verified_purposes text NOT NULL CHECK (verified_purposes ~ '^((BOOK|WAITLIST|ARRIVAL)(,(BOOK|WAITLIST|ARRIVAL))*)?$'),
 evidence_kinds text NOT NULL CHECK (evidence_kinds ~ '^(DEMOGRAPHICS|MRN|DOCUMENT|GUARDIAN|PROVISIONAL_RECORD)(,(DEMOGRAPHICS|MRN|DOCUMENT|GUARDIAN|PROVISIONAL_RECORD))*$'),
 document_types text NOT NULL CHECK (length(document_types) <= 4000),
 reason_code text NOT NULL CHECK (reason_code ~ '^[A-Z][A-Z0-9_]{2,63}$'),
 changed_by uuid NOT NULL,
 changed_at timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, version),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, facility_id) REFERENCES hospital_facilities(tenant_id, facility_id)
);

-- One row per identity proof issued by Medicuria itself. It binds facility, patient and revision, purpose, actor, assurance, evidence and expiry. Append-only.
-- approved_by and co_approved_by are the people who registered and who verified the identity; a user of the proof must differ from at least one of them.
CREATE TABLE patient_identity_proofs (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 proof_id uuid NOT NULL,
 command_id uuid NOT NULL,
 patient_id uuid NOT NULL,
 patient_revision bigint NOT NULL CHECK (patient_revision > 0),
 purpose text NOT NULL CHECK (purpose IN ('BOOK','WAITLIST','ARRIVAL')),
 actor_id uuid NOT NULL,
 assurance text NOT NULL CHECK (assurance IN ('VERIFIED','PROVISIONAL')),
 evidence_kind text NOT NULL CHECK (evidence_kind IN ('DEMOGRAPHICS','MRN','DOCUMENT','GUARDIAN','PROVISIONAL_RECORD')),
 evidence_ref text CHECK (evidence_ref IS NULL OR evidence_ref ~ '^[A-Za-z0-9:._/-]{8,200}$'),
 document_type text CHECK (document_type IS NULL OR document_type ~ '^[A-Z][A-Z0-9_]{1,39}$'),
 guardian_relation text CHECK (guardian_relation IS NULL OR guardian_relation IN ('MOTHER','FATHER','LEGAL_GUARDIAN','NEXT_OF_KIN')),
 approved_by uuid NOT NULL,
 co_approved_by uuid,
 issued_at timestamptz NOT NULL,
 present_by timestamptz NOT NULL,
 valid_until timestamptz NOT NULL,
 PRIMARY KEY (tenant_id, facility_id, proof_id),
 UNIQUE (tenant_id, facility_id, command_id),
 FOREIGN KEY (tenant_id, patient_id, facility_id) REFERENCES patient_master_index(tenant_id, patient_id, home_facility_id),
 CHECK (present_by > issued_at AND present_by <= issued_at + interval '15 minutes' AND valid_until >= present_by),
 CHECK (valid_until <= issued_at + CASE assurance WHEN 'VERIFIED' THEN interval '365 days' ELSE interval '30 days' END),
 CHECK ((assurance='VERIFIED') = (co_approved_by IS NOT NULL)),
 CHECK (co_approved_by IS NULL OR co_approved_by <> approved_by),
 CHECK (co_approved_by IS NOT NULL OR approved_by <> actor_id),
 CHECK (evidence_kind NOT IN ('DOCUMENT','GUARDIAN') OR evidence_ref IS NOT NULL),
 CHECK ((evidence_kind='DOCUMENT') = (document_type IS NOT NULL)),
 CHECK ((evidence_kind='GUARDIAN') = (guardian_relation IS NOT NULL)),
 CHECK (evidence_kind <> 'PROVISIONAL_RECORD' OR assurance='PROVISIONAL')
);
CREATE INDEX patient_identity_proofs_patient_idx ON patient_identity_proofs(tenant_id, patient_id, issued_at);

-- The version of both patients and the impact the proposer saw. Older pending requests have no value here: they are refused as stale and proposed again.
ALTER TABLE patient_unmerge_requests ADD COLUMN target_revision bigint CHECK (target_revision > 0);
ALTER TABLE patient_unmerge_requests ADD COLUMN impact_digest text CHECK (impact_digest ~ '^[0-9a-f]{64}$');
ALTER TABLE patient_unmerge_requests ADD COLUMN approved_impact_digest text CHECK (approved_impact_digest ~ '^[0-9a-f]{64}$');

-- One row per record written after the merge and before its reversal. The record itself is never touched: the row says which person it is about, once two people agreed.
CREATE TABLE patient_reversal_items (
 tenant_id uuid NOT NULL,
 facility_id uuid NOT NULL,
 item_id uuid NOT NULL,
 unmerge_request_id uuid NOT NULL,
 record_type text NOT NULL CHECK (record_type ~ '^[a-z0-9_]{3,63}$'),
 record_ref text NOT NULL CHECK (length(record_ref) BETWEEN 1 AND 200),
 filed_patient_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL,
 source_patient_id uuid NOT NULL,
 target_patient_id uuid NOT NULL,
 status text NOT NULL CHECK (status IN ('OPEN','PROPOSED','ASSIGNED')),
 version bigint NOT NULL CHECK (version > 0),
 assigned_patient_id uuid,
 evidence_ref text CHECK (evidence_ref IS NULL OR evidence_ref ~ '^[A-Za-z0-9:._/-]{8,200}$'),
 proposed_by uuid,
 proposed_at timestamptz,
 decided_by uuid,
 decided_at timestamptz,
 PRIMARY KEY (tenant_id, facility_id, item_id),
 UNIQUE (tenant_id, facility_id, unmerge_request_id, record_type, record_ref),
 FOREIGN KEY (tenant_id, facility_id, unmerge_request_id) REFERENCES patient_unmerge_requests(tenant_id, facility_id, request_id),
 CHECK (filed_patient_id IN (source_patient_id, target_patient_id)),
 CHECK (assigned_patient_id IS NULL OR assigned_patient_id IN (source_patient_id, target_patient_id)),
 CHECK ((status='OPEN') = (assigned_patient_id IS NULL AND evidence_ref IS NULL AND proposed_by IS NULL AND proposed_at IS NULL)),
 CHECK ((status='ASSIGNED') = (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
 CHECK (decided_by IS NULL OR decided_by <> proposed_by)
);
CREATE INDEX patient_reversal_items_open_idx ON patient_reversal_items(tenant_id, facility_id, recorded_at, item_id) WHERE status <> 'ASSIGNED';

CREATE FUNCTION patient_reversal_item_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN
 IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a reconciliation item is never deleted' USING ERRCODE='23514'; END IF;
 IF TG_OP = 'INSERT' THEN
  IF NEW.status <> 'OPEN' OR NEW.version <> 1 OR NOT EXISTS (SELECT 1 FROM patient_unmerge_requests u WHERE u.tenant_id=NEW.tenant_id AND u.facility_id=NEW.facility_id
    AND u.request_id=NEW.unmerge_request_id AND u.status='APPROVED' AND u.source_patient_id=NEW.source_patient_id AND u.target_patient_id=NEW.target_patient_id) THEN
   RAISE EXCEPTION 'a reconciliation item starts open on an approved reversal' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
 END IF;
 IF ROW(NEW.tenant_id,NEW.facility_id,NEW.item_id,NEW.unmerge_request_id,NEW.record_type,NEW.record_ref,NEW.filed_patient_id,NEW.recorded_at,NEW.source_patient_id,NEW.target_patient_id)
  IS DISTINCT FROM ROW(OLD.tenant_id,OLD.facility_id,OLD.item_id,OLD.unmerge_request_id,OLD.record_type,OLD.record_ref,OLD.filed_patient_id,OLD.recorded_at,OLD.source_patient_id,OLD.target_patient_id)
  OR NEW.version <> OLD.version + 1 OR NOT (
   (OLD.status='OPEN' AND NEW.status='PROPOSED') OR (OLD.status='PROPOSED' AND NEW.status='OPEN') OR
   (OLD.status='PROPOSED' AND NEW.status='ASSIGNED' AND ROW(NEW.assigned_patient_id,NEW.evidence_ref,NEW.proposed_by,NEW.proposed_at)
     IS NOT DISTINCT FROM ROW(OLD.assigned_patient_id,OLD.evidence_ref,OLD.proposed_by,OLD.proposed_at))) THEN
  RAISE EXCEPTION 'reconciliation item transition refused' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $guard$;
CREATE TRIGGER patient_reversal_item_guard BEFORE INSERT OR UPDATE OR DELETE ON patient_reversal_items FOR EACH ROW EXECUTE FUNCTION patient_reversal_item_guard();

CREATE FUNCTION patient_identity_append_only() RETURNS trigger LANGUAGE plpgsql AS $guard$
BEGIN RAISE EXCEPTION 'this identity record is append-only' USING ERRCODE='23514'; END $guard$;
CREATE TRIGGER patient_identity_proofs_append_only BEFORE UPDATE OR DELETE ON patient_identity_proofs FOR EACH ROW EXECUTE FUNCTION patient_identity_append_only();
CREATE TRIGGER patient_identity_proof_settings_append_only BEFORE UPDATE OR DELETE ON patient_identity_proof_settings FOR EACH ROW EXECUTE FUNCTION patient_identity_append_only();
CREATE TRIGGER patient_provisional_reasons_append_only BEFORE UPDATE OR DELETE ON patient_provisional_reasons FOR EACH ROW EXECUTE FUNCTION patient_identity_append_only();

ALTER TABLE patient_identity_proof_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_proof_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_provisional_reasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_provisional_reasons FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_proofs ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_identity_proofs FORCE ROW LEVEL SECURITY;
ALTER TABLE patient_reversal_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE patient_reversal_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON patient_provisional_reasons, patient_identity_proofs, patient_reversal_items, patient_identity_proof_settings FROM PUBLIC;
REVOKE ALL ON FUNCTION patient_reversal_item_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION patient_identity_append_only() FROM PUBLIC;
-- The new tables are covered by the M39 cell write fence (V145).
SELECT public.m39_attach_cell_write_fence();
