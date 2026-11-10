-- SYNTHETIC-DEMO ONLY. Maps the owner's fictional demo baseline (PR #432) into clinical_synthetic_test. Never run against real data.
-- Run by init/seed.sh as the admin role with: -v tenant -v facility -v approver -v labverifier; it reads /demo/synqoria-demo-v2.json itself (too large for a command-line variable).
-- Idempotent: every id is derived from the DEMO id, and every insert is ON CONFLICT DO NOTHING. Every row is labelled SYNTHETIC-DEMO.
DO $$ BEGIN
  IF coalesce(current_setting('synqoria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set synqoria.synthetic_only=yes to confirm this is a synthetic-data database';
  END IF;
END $$;
\set demo `cat /demo/synqoria-demo-v2.json`
CREATE TEMP TABLE demo AS SELECT (:'demo')::jsonb AS d;
DO $$ BEGIN
  IF (SELECT (d->'manifest'->>'synthetic') FROM demo) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'refused: the demo dataset manifest is not marked synthetic';
  END IF;
END $$;

-- M04: demo rooms become wards, demo beds become in-service beds of those wards.
INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at)
SELECT :'tenant'::uuid,:'facility'::uuid,md5('SYNTHETIC-DEMO:'||(r->>'id'))::uuid,
       'DEMO-R'||right(r->>'id',4),left('SYNTHETIC-DEMO '||(r->>'label'),120),'ACTIVE',now()
FROM demo,jsonb_array_elements(d->'baseline'->'records'->'rooms') r
ON CONFLICT DO NOTHING;
INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at)
SELECT :'tenant'::uuid,:'facility'::uuid,md5('SYNTHETIC-DEMO:'||(b->>'id'))::uuid,md5('SYNTHETIC-DEMO:'||(b->>'room_id'))::uuid,
       'DEMO-B'||right(b->>'id',4),CASE WHEN b->>'operational_status'='active' THEN 'IN_SERVICE' ELSE 'OUT_OF_SERVICE' END,now()
FROM demo,jsonb_array_elements(d->'baseline'->'records'->'beds') b
ON CONFLICT DO NOTHING;

-- M11: the synthetic result verifier persona's LAB_RESULT_VERIFIER entry in the M05 professional-authority registry, granted by a different
-- synthetic person. SYNTHETIC-DEMO evidence, not a real qualification; it lasts seven days, like the stack's certificates.
INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,valid_until,granted_by,granted_at)
VALUES(:'tenant'::uuid,:'facility'::uuid,md5('SYNTHETIC-DEMO:LAB_RESULT_VERIFIER:'||:'labverifier')::uuid,md5('SYNTHETIC-DEMO:cmd:LAB_RESULT_VERIFIER:'||:'labverifier')::uuid,
       :'labverifier'::uuid,'LAB_RESULT_VERIFIER','SYNTHETIC-DEMO-NOT-A-QUALIFICATION',now()-interval '1 minute',now()+interval '7 days',:'approver'::uuid,now())
ON CONFLICT DO NOTHING;
