-- SYNTHETIC DATA ONLY. Stands in for the independent institutional authorities that, in production, issue the four RECEIVE proofs
-- (legal death, identity attestation, intake authorization, sealed belongings) the intake API requires. The runtime role has SELECT only.
--   PGOPTIONS="-c medicuria.synthetic_only=yes" psql -d <synthetic db> -v ON_ERROR_STOP=1 -v cell=<uuid> -v facility=<uuid> \
--     -v decedent=<uuid> -v issuer=<uuid> -v death=DEATH-SYN-1 -v intake=INCOMING-SYN-1 -v authorization=INTAKE-AUTH-SYN-1 -v seal=SEAL-SYN-1 \
--     -f m27_synthetic_incoming_proofs.sql
-- The references you pass are exactly what POST /cases must carry as deathRef / intakeRef / authorizationRef / belongingsSealRef.
-- issuer must be a uuid that is NOT the user who will perform the intake.
DO $$ BEGIN
  IF coalesce(current_setting('medicuria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set medicuria.synthetic_only=yes to confirm this is a synthetic-data database';
  END IF;
END $$;
INSERT INTO medicuria_operations.mortuary_authority_evidence
  (proof_id,cell_id,facility_id,decedent_ref,case_id,for_action,expected_version,proof_kind,external_ref,authority_issuer,approved_by,
   valid_from,valid_until,digest_sha256)
SELECT gen_random_uuid(),:'cell'::uuid,:'facility'::uuid,:'decedent'::uuid,NULL,'RECEIVE',0,k.kind,k.ref,'SYNTHETIC-AUTHORITY-NOT-REAL',:'issuer'::uuid,
   clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '8 hours',repeat('0',64)
FROM (VALUES ('DEATH_CONFIRMED',:'death'),('IDENTITY_ATTESTED',:'intake'),('INTAKE_AUTHORIZED',:'authorization'),('BELONGINGS_SEALED',:'seal')) AS k(kind,ref);
