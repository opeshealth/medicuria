-- SYNTHETIC role accounts ONLY: registers the laboratory manager and scientist accounts (and their colleagues) as result validators, as
-- seed-demo-clinical.sql does for the labverifier account (owner decision of 21 December 2026). This is not a professional qualification: the evidence
-- says so, it ends after 45 days, and it can only be revoked, never edited. A real person is registered in the Practitioner registry with a verified credential.
-- Run as the database owner: psql -v tenant -v facility -v approver -v people="uuid,uuid,...". Running it again adds nothing.
DO $$ BEGIN
  IF coalesce(current_setting('medicuria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set medicuria.synthetic_only=yes to confirm these are synthetic role accounts';
  END IF;
END $$;
INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,valid_until,granted_by,granted_at)
SELECT :'tenant'::uuid,:'facility'::uuid,md5('SYNTHETIC-DEMO:LAB_RESULT_VERIFIER:'||p)::uuid,md5('SYNTHETIC-DEMO:cmd:LAB_RESULT_VERIFIER:'||p)::uuid,
       p::uuid,'LAB_RESULT_VERIFIER','SYNTHETIC-DEMO-NOT-A-QUALIFICATION',now()-interval '1 minute',now()+interval '45 days',:'approver'::uuid,now()
FROM unnest(string_to_array(:'people',',')) p
WHERE p::uuid <> :'approver'::uuid
ON CONFLICT DO NOTHING;
