-- SYNTHETIC-DEMO ONLY. Maps the owner's fictional demo baseline (PR #432) into clinical_synthetic_test. Never run against real data.
-- Run by init/seed.sh as the admin role with: -v tenant -v facility -v approver -v labverifier; it reads /demo/medicuria-demo.json itself (too large for a command-line variable).
-- Idempotent: every id is derived from the DEMO id, and every insert is ON CONFLICT DO NOTHING. Every row is labelled SYNTHETIC-DEMO.
DO $$ BEGIN
  IF coalesce(current_setting('medicuria.synthetic_only', true),'') <> 'yes' THEN
    RAISE EXCEPTION 'refused: set medicuria.synthetic_only=yes to confirm this is a synthetic-data database';
  END IF;
END $$;
\set demo `cat /demo/medicuria-demo.json`
CREATE TEMP TABLE demo AS SELECT (:'demo')::jsonb AS d;
DO $$ BEGIN
  IF (SELECT (d->'manifest'->>'synthetic') FROM demo) IS DISTINCT FROM 'true' THEN
    RAISE EXCEPTION 'refused: the demo dataset manifest is not marked synthetic';
  END IF;
END $$;

-- Ward and bed ids must be canonical (RFC 4122 version 5, variant 8-b) UUIDs: the browser routes (bed assignment, transfer destination) refuse any other shape,
-- and a bare md5(...)::uuid has random version and variant digits. Same input, same id on every run.
CREATE FUNCTION pg_temp.demo_uuid(seed text) RETURNS uuid LANGUAGE sql IMMUTABLE AS
$f$ SELECT (substr(h,1,12)||'5'||substr(h,14,3)||'a'||substr(h,18,3)||substr(h,21,12))::uuid FROM (SELECT md5(seed) AS h) x $f$;
-- M04: demo rooms become wards, demo beds become in-service beds of those wards. A ward or bed that already exists (found by its code) keeps its id, so a
-- re-run on a database seeded before the canonical-id fix adds nothing and breaks nothing.
INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,created_at)
SELECT :'tenant'::uuid,:'facility'::uuid,
       coalesce((SELECT w.ward_id FROM ward_units w WHERE w.tenant_id=:'tenant'::uuid AND w.facility_id=:'facility'::uuid AND w.ward_code='W-'||right(r->>'id',2)),
                pg_temp.demo_uuid('SYNTHETIC-DEMO:'||(r->>'id'))),
       'W-'||right(r->>'id',2),left(r->>'label',120),'ACTIVE',now()
FROM demo,jsonb_array_elements(d->'baseline'->'records'->'rooms') r
ON CONFLICT DO NOTHING;
INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,created_at)
SELECT :'tenant'::uuid,:'facility'::uuid,
       coalesce((SELECT x.bed_id FROM ward_beds x JOIN ward_units w ON w.tenant_id=x.tenant_id AND w.facility_id=x.facility_id AND w.ward_id=x.ward_id
                  WHERE x.tenant_id=:'tenant'::uuid AND x.facility_id=:'facility'::uuid AND w.ward_code='W-'||right(b->>'room_id',2) AND x.bed_code='B-'||right(b->>'id',3)),
                pg_temp.demo_uuid('SYNTHETIC-DEMO:'||(b->>'id'))),
       coalesce((SELECT w.ward_id FROM ward_units w WHERE w.tenant_id=:'tenant'::uuid AND w.facility_id=:'facility'::uuid AND w.ward_code='W-'||right(b->>'room_id',2)),
                pg_temp.demo_uuid('SYNTHETIC-DEMO:'||(b->>'room_id'))),
       'B-'||right(b->>'id',3),CASE WHEN b->>'operational_status'='active' THEN 'IN_SERVICE' ELSE 'OUT_OF_SERVICE' END,now()
FROM demo,jsonb_array_elements(d->'baseline'->'records'->'beds') b
ON CONFLICT DO NOTHING;

-- M11: the synthetic result verifier persona's LAB_RESULT_VERIFIER entry in the M05 professional-authority registry, granted by a different
-- synthetic person. SYNTHETIC-DEMO evidence, not a real qualification; it lasts 45 days, enough for a one-month pilot.
INSERT INTO professional_authority_grants(tenant_id,facility_id,grant_id,command_id,practitioner_id,privilege_code,evidence_ref,valid_from,valid_until,granted_by,granted_at)
VALUES(:'tenant'::uuid,:'facility'::uuid,md5('SYNTHETIC-DEMO:LAB_RESULT_VERIFIER:'||:'labverifier')::uuid,md5('SYNTHETIC-DEMO:cmd:LAB_RESULT_VERIFIER:'||:'labverifier')::uuid,
       :'labverifier'::uuid,'LAB_RESULT_VERIFIER','SYNTHETIC-DEMO-NOT-A-QUALIFICATION',now()-interval '1 minute',now()+interval '45 days',:'approver'::uuid,now())
ON CONFLICT DO NOTHING;
