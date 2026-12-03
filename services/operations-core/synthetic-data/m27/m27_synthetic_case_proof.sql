-- SYNTHETIC DATA ONLY. One case-bound independent proof (IDENTIFY, STORE, TRANSFER, REVIEW_RELEASE, AUTHORIZE_RELEASE, HANDOVER steps).
-- It binds to the case id, the step and the case version the step will be submitted at (CaseView.version before the action).
--   PGOPTIONS="-c medicuria.synthetic_only=yes" psql -d <synthetic db> -v ON_ERROR_STOP=1 -v cell=<uuid> -v facility=<uuid> -v decedent=<uuid> \
--     -v case_id=<uuid> -v action=STORE -v version=2 -v kind=STORAGE_SAFE -v ref=SAFE-SYN-1 -v storage=BAY-SYN-1 -v receiver=<uuid-or-empty> \
--     -v witness=<uuid-or-empty> -v recipient=<ref-or-empty> -v issuer=<uuid> -f m27_synthetic_case_proof.sql
-- Pairings used by the code (kind -> action -> bound fields):
--   IDENTITY_VERIFIED -> IDENTIFY | STORAGE_SAFE -> STORE (storage, receiver) | CUSTODY_ACCEPTED -> TRANSFER (storage, receiver)
--   LEGAL_RELEASE and RECIPIENT_VERIFIED -> REVIEW_RELEASE (recipient) | RELEASE_AUTHORIZATION and RECIPIENT_VERIFIED -> AUTHORIZE_RELEASE (recipient)
--   HANDOVER_RECEIPT, RECIPIENT_VERIFIED, BELONGINGS_RELEASED -> HANDOVER (witness, recipient)
-- For RECIPIENT_VERIFIED the recipient value must equal ref. Empty variables mean "not bound".
DO $$ BEGIN
  IF coalesce(current_setting('medicuria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set medicuria.synthetic_only=yes to confirm this is a synthetic-data database';
  END IF;
END $$;
INSERT INTO medicuria_operations.mortuary_authority_evidence
  (proof_id,cell_id,facility_id,decedent_ref,case_id,for_action,expected_version,proof_kind,external_ref,authority_issuer,approved_by,
   valid_from,valid_until,digest_sha256,storage_code,receiving_staff_id,witness_staff_id,recipient_ref)
VALUES (gen_random_uuid(),:'cell'::uuid,:'facility'::uuid,:'decedent'::uuid,:'case_id'::uuid,:'action',:'version'::bigint,:'kind',:'ref',
   'SYNTHETIC-AUTHORITY-NOT-REAL',:'issuer'::uuid,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '8 hours',repeat('0',64),
   nullif(:'storage',''),nullif(:'receiver','')::uuid,nullif(:'witness','')::uuid,nullif(:'recipient',''));
