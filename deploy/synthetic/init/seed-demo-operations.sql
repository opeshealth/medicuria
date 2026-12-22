-- SYNTHETIC-DEMO ONLY. Maps the owner's fictional demo baseline (PR #432) into operations_synthetic_test. Never run against real data.
-- Run by init/seed.sh as the admin role with: -v cell -v facility -v storekeeper -v assetofficer; it reads /demo/medicuria-demo.json itself (too large for a command-line variable).
-- Records start in each module's first status, created by the maker persona, so the separate checker persona can act on them in the browser.
-- Record ids are RFC 4122 shaped (version 4, variant 8): the web proxy and workbench only open records whose id has valid version and variant digits.
-- Idempotent: ids derive from the DEMO id; ON CONFLICT DO NOTHING. Titles are plain words (owner, 22 December 2026); the first audit
-- line of each record (event id made from 'SYNTHETIC-DEMO:event:'||id) is how reset-demo-hospital.catalog recognises these rows.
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

CREATE TEMP TABLE demo_items(id uuid,module_id text,record_type text,status text,actor uuid,fields jsonb);
-- M22: the demo's non-medication stores events become general-store stock items (no medication class is ever used).
INSERT INTO demo_items
SELECT overlay(overlay(md5('SYNTHETIC-DEMO:M22:'||(r->>'id')) placing '4' from 13) placing '8' from 17)::uuid,'M22','STOCK_ITEM','QUARANTINED',:'storekeeper'::uuid,
       jsonb_build_object('title',left(r->>'display',120),'sku','GS-'||right(r->>'id',4),'unit','EA',
         'description',r->>'record_type',
         'stockClass',CASE r->>'record_type' WHEN 'Linen issue' THEN 'LINEN' WHEN 'Cleaning checklist' THEN 'HOUSEKEEPING' ELSE 'GENERAL_SUPPLIES' END,
         'medication','false')
FROM demo,jsonb_array_elements(d->'scenario_records') r
-- Goods receipt and stock adjustment records in the demo belong to a medication supply scenario, so they stay out of non-medication stores.
WHERE r->>'record_type' IN ('Linen issue','Cleaning checklist') AND upper(r->>'display') !~ '(MED|PHARM|DRUG)';
-- M23: the demo's beds become registered assets awaiting commissioning.
INSERT INTO demo_items
SELECT overlay(overlay(md5('SYNTHETIC-DEMO:M23:'||(b->>'id')) placing '4' from 13) placing '8' from 17)::uuid,'M23','ASSET','REGISTERED',:'assetofficer'::uuid,
       jsonb_build_object('title',left((rm->>'label')||' '||(b->>'label'),120),
         'description','Hospital bed')
FROM demo,jsonb_array_elements(d->'baseline'->'records'->'beds') b
JOIN jsonb_array_elements((SELECT d->'baseline'->'records'->'rooms' FROM demo)) rm ON rm->>'id'=b->>'room_id';

INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)
SELECT id,:'cell'::uuid,:'facility'::uuid,module_id,record_type,status,1,actor,actor,fields FROM demo_items
ON CONFLICT DO NOTHING;
INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)
SELECT md5('SYNTHETIC-DEMO:event:'||i.id)::uuid,:'cell'::uuid,:'facility'::uuid,i.id,i.module_id,'CREATE',NULL,i.status,1,i.actor,
       md5('SYNTHETIC-DEMO:cmd:'||i.id)::uuid,encode(sha256(convert_to(i.fields::text,'UTF8')),'hex')
FROM demo_items i
ON CONFLICT DO NOTHING;
