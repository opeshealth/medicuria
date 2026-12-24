-- Plain names in the scheduling database (owner, 22 December 2026: nothing a member of staff reads says demo or synthetic).
-- Changes: the English and French names of clinics, rooms and other bookable resources.
-- Left alone on purpose: resource codes (keys: the screens show the name), booked appointments, audit rows.
-- Only rows that still carry the old marker change, so a name the hospital wrote itself is never touched and a second run changes nothing.
-- No trigger is switched off. One transaction: all of it, or nothing. Codes, ids and links stay as they are.
-- Run as the database owner, after a backup: psql -v ON_ERROR_STOP=1 -v actor=<subject id of the administrator who orders it> -d <database> -f plain-names-scheduling.sql
\if :{?actor}
\else
\echo 'refused: say who orders this change with -v actor=<subject id>'
SELECT 1/0 AS actor_is_required;
\endif
BEGIN;
SELECT set_config('medicuria.plain_names_actor',(:'actor')::uuid::text,true) \gset plain_
-- A resource made before names existed has a code only; the two the set-up made get their words.
CREATE TEMP TABLE plain_names ON COMMIT DROP AS
SELECT id,CASE WHEN name_en IS NULL AND resource_code='SYNTHETIC_GENERAL_CLINIC' THEN 'General clinic' WHEN name_en IS NULL AND resource_code='SYNTHETIC_IMAGING_ROOM' THEN 'Imaging room'
  ELSE regexp_replace(name_en,'^SYNTHETIC(-DEMO)?[ :]+(?=[^ ])','') END AS en,
 CASE WHEN name_fr IS NULL AND resource_code='SYNTHETIC_GENERAL_CLINIC' THEN 'Consultation générale' WHEN name_fr IS NULL AND resource_code='SYNTHETIC_IMAGING_ROOM' THEN 'Salle d’imagerie'
  ELSE regexp_replace(name_fr,'^(SYNTHETIC(-DEMO)?|SYNTHÉTIQUE)[ :]+(?=[^ ])','') END AS fr FROM medicuria_schedule.resources;
WITH renamed AS (UPDATE medicuria_schedule.resources r SET name_en=p.en,name_fr=p.fr,version=version+1 FROM plain_names p
 WHERE p.id=r.id AND (r.name_en,r.name_fr) IS DISTINCT FROM (p.en,p.fr) RETURNING r.id,r.cell_id,r.facility_id,r.version)
INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,aggregate_id,action,version,actor_id,command_id)
SELECT gen_random_uuid(),cell_id,facility_id,'resource',id,'RENAME',version,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid() FROM renamed;
COMMIT;
