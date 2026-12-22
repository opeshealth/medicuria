-- Plain names in the hr database (owner, 22 December 2026: nothing a member of staff reads says demo or synthetic).
-- Changes: the department and position the set-up created, the first name written as a marker on staff records, and marker text in staff profiles.
-- Left alone on purpose: staff credentials (a verified credential is frozen; the person withdraws it and enters the real one), notes on past staff changes and rosters, audit rows.
-- Only rows that still carry the old marker change, so a name the hospital wrote itself is never touched and a second run changes nothing.
-- No trigger is switched off. One transaction: all of it, or nothing. Codes, ids and links stay as they are.
-- Run as the database owner, after a backup: psql -v ON_ERROR_STOP=1 -v actor=<subject id of the administrator who orders it> -d <database> -f plain-names-hr.sql
\if :{?actor}
\else
\echo 'refused: say who orders this change with -v actor=<subject id>'
SELECT 1/0 AS actor_is_required;
\endif
BEGIN;
SELECT set_config('medicuria.plain_names_actor',(:'actor')::uuid::text,true) \gset plain_
WITH renamed AS (UPDATE medicuria_hr.departments SET name='Clinical services' WHERE name='SYNTHETIC Demo Clinical Department' RETURNING *)
INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT gen_random_uuid(),cell_id,facility_id,'DEPARTMENT',id,'PLAIN_NAME',NULL,'APPLIED',1,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid(),'{}'::jsonb,
 encode(sha256(convert_to('DEPARTMENT'||id||'PLAIN_NAME'||1||'{}','UTF8')),'hex') FROM renamed;
WITH renamed AS (UPDATE medicuria_hr.positions SET title='Clinical staff' WHERE title='SYNTHETIC Demo Clinical Staff' RETURNING *)
INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT gen_random_uuid(),cell_id,facility_id,'POSITION',id,'PLAIN_NAME',NULL,'APPLIED',1,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid(),'{}'::jsonb,
 encode(sha256(convert_to('POSITION'||id||'PLAIN_NAME'||1||'{}','UTF8')),'hex') FROM renamed;
-- The set-up wrote the marker as the first name and the job as the family name: "Staff Pharmacist" from now on, until HR enters the person.
WITH renamed AS (UPDATE medicuria_hr.staff SET given_name='Staff',version=version+1,updated_at=clock_timestamp() WHERE given_name='SYNTHETIC' RETURNING *)
INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT gen_random_uuid(),cell_id,facility_id,'STAFF',id,'PLAIN_NAME',NULL,'APPLIED',version,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid(),'{}'::jsonb,
 encode(sha256(convert_to('STAFF'||id||'PLAIN_NAME'||version||'{}','UTF8')),'hex') FROM renamed;
WITH renamed AS (UPDATE medicuria_hr.staff_profiles SET
  preferred_name=regexp_replace(preferred_name,'(^|Dr )Synthetic (?=[^ ])','\1'),
  work_email=replace(work_email,'@synthetic.example','@hospital.example'),
  city=CASE WHEN city='SYNTHETIC City' THEN 'Not recorded' ELSE city END,
  country=CASE WHEN country='SYNTHETIC Country' THEN 'Not recorded' ELSE country END,
  emergency_name=CASE WHEN emergency_name='SYNTHETIC Contact' THEN 'Not recorded' ELSE emergency_name END,
  version=version+1,updated_by=current_setting('medicuria.plain_names_actor')::uuid,updated_at=clock_timestamp()
 WHERE preferred_name ~ '^(Dr )?Synthetic [^ ]' OR work_email LIKE '%@synthetic.example' OR city='SYNTHETIC City' OR country='SYNTHETIC Country' OR emergency_name='SYNTHETIC Contact'
 RETURNING staff_id AS id,cell_id,facility_id,version)
INSERT INTO medicuria_hr.audit_events(event_id,cell_id,facility_id,aggregate_type,aggregate_id,action,from_status,to_status,aggregate_version,actor_id,command_id,details,digest)
SELECT gen_random_uuid(),cell_id,facility_id,'STAFF_PROFILE',id,'PLAIN_NAME',NULL,'APPLIED',version,current_setting('medicuria.plain_names_actor')::uuid,gen_random_uuid(),'{}'::jsonb,
 encode(sha256(convert_to('STAFF_PROFILE'||id||'PLAIN_NAME'||version||'{}','UTF8')),'hex') FROM renamed;
COMMIT;
