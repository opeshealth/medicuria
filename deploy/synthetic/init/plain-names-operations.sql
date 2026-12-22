-- Plain names in the operations database (owner, 22 December 2026: nothing a member of staff reads says demo or synthetic).
-- Changes: title, description and visible stock number of the general-store items (M22) and equipment (M23) the set-up created.
-- Left alone on purpose: charge codes, ledger accounts, prices, invoices, receipts, payments, approved print templates (all frozen: the set-up script retires an old template and a second person approves the new one), past requests that copied an old title, audit rows.
-- Only rows that still carry the old marker change, so a name the hospital wrote itself is never touched and a second run changes nothing.
-- No trigger is switched off. One transaction: all of it, or nothing. Codes, ids and links stay as they are.
-- Run as the database owner, after a backup: psql -v ON_ERROR_STOP=1 -v actor=<subject id of the administrator who orders it> -d <database> -f plain-names-operations.sql
\if :{?actor}
\else
\echo 'refused: say who orders this change with -v actor=<subject id>'
SELECT 1/0 AS actor_is_required;
\endif
BEGIN;
SELECT set_config('medicuria.plain_names_actor',(:'actor')::uuid::text,true) \gset plain_
CREATE TEMP TABLE plain_items ON COMMIT DROP AS
SELECT i.id,i.cell_id,i.facility_id,i.fields||jsonb_strip_nulls(jsonb_build_object(
  'title',CASE WHEN i.fields->>'title' ~ '^SYNTHETIC-DEMO [^ ]' THEN regexp_replace(i.fields->>'title','^SYNTHETIC-DEMO ','') END,
  'description',CASE WHEN i.fields->>'description' ~ '^SYNTHETIC-DEMO record ' THEN CASE WHEN i.module_id='M23' THEN 'Hospital bed' ELSE coalesce(substring(i.fields->>'description' from '\((.+)\)$'),'General store item') END END,
  'sku',CASE WHEN i.fields->>'sku' ~ '^DEMO-.' THEN 'GS-'||substr(i.fields->>'sku',6) END)) AS fields
FROM medicuria_operations.items i WHERE i.module_id IN ('M22','M23') AND i.record_type IN ('STOCK_ITEM','ASSET')
 AND (i.fields->>'title' ~ '^SYNTHETIC-DEMO [^ ]' OR i.fields->>'description' ~ '^SYNTHETIC-DEMO record ' OR i.fields->>'sku' ~ '^DEMO-.');
WITH renamed AS (UPDATE medicuria_operations.items i SET fields=p.fields,version=i.version+1 FROM plain_items p
 WHERE i.id=p.id AND i.cell_id=p.cell_id AND i.facility_id=p.facility_id RETURNING i.id,i.cell_id,i.facility_id,i.module_id,i.status,i.version,i.fields)
INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)
SELECT gen_random_uuid(),cell_id,facility_id,id,module_id,'PLAIN_NAME',status,status,version,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid(),encode(sha256(convert_to(fields::text,'UTF8')),'hex') FROM renamed;
COMMIT;
