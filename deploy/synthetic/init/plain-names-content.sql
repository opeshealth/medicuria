-- Plain names in the content database (owner, 22 December 2026: nothing a member of staff reads says demo or synthetic).
-- Changes: the names of the code lists (units, routes, frequencies, products).
-- Left alone on purpose: published concepts, approved formulary entries, rule packages and activations (approved clinical content is frozen; the web shows their words without the marker, see apps/web/lib/plain-label.mjs).
-- Only rows that still carry the old marker change, so a name the hospital wrote itself is never touched and a second run changes nothing.
-- No trigger is switched off. One transaction: all of it, or nothing. Codes, ids and links stay as they are.
-- Run as the database owner, after a backup: psql -v ON_ERROR_STOP=1 -v actor=<subject id of the administrator who orders it> -d <database> -f plain-names-content.sql
\if :{?actor}
\else
\echo 'refused: say who orders this change with -v actor=<subject id>'
SELECT 1/0 AS actor_is_required;
\endif
BEGIN;
SELECT set_config('medicuria.plain_names_actor',(:'actor')::uuid::text,true) \gset plain_
WITH renamed AS (UPDATE medicuria_content.code_systems c SET name=n.plain
 FROM (SELECT id,CASE name WHEN 'SYNTHETIC demo products' THEN 'Products' WHEN 'SYNTHETIC demo units' THEN 'Units' WHEN 'SYNTHETIC demo routes' THEN 'Routes'
   WHEN 'SYNTHETIC demo frequencies' THEN 'Frequencies' WHEN 'Cameroon 2026 reference - demo selection' THEN 'Cameroon 2026 reference - selection' END AS plain FROM medicuria_content.code_systems) n
 WHERE c.id=n.id AND n.plain IS NOT NULL RETURNING c.id,c.cell_id,c.facility_id)
INSERT INTO medicuria_content.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT gen_random_uuid(),cell_id,facility_id,'CODE_SYSTEM',id,'PLAIN_NAME',NULL,'APPLIED',1,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid(),'{}'::jsonb,
 encode(sha256(convert_to('CODE_SYSTEM'||id||'PLAIN_NAME1{}','UTF8')),'hex') FROM renamed;
COMMIT;
