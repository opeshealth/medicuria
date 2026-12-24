-- Plain names in the clinical database (owner, 22 December 2026: nothing a member of staff reads says demo or synthetic).
-- Changes: ward names, consultation point names, and the names of the staff assigned to a point.
-- Left alone on purpose: patients and their records, signed notes, orders, verified results, practitioner registry and credentials, laboratory, imaging, triage and dose settings (approved versions are frozen: the set-up scripts put a new version forward and a second person approves it).
-- Only rows that still carry the old marker change, so a name the hospital wrote itself is never touched and a second run changes nothing.
-- No trigger is switched off. One transaction: all of it, or nothing. Codes, ids and links stay as they are.
-- Run as the database owner, after a backup: psql -v ON_ERROR_STOP=1 -v actor=<subject id of the administrator who orders it> -d <database> -f plain-names-clinical.sql
\if :{?actor}
\else
\echo 'refused: say who orders this change with -v actor=<subject id>'
SELECT 1/0 AS actor_is_required;
\endif
BEGIN;
SELECT set_config('medicuria.plain_names_actor',(:'actor')::uuid::text,true) \gset plain_
UPDATE public.ward_units SET ward_name='General ward',revision=revision+1 WHERE ward_name='SYNTHETIC ward';
UPDATE public.ward_units SET ward_name=upper(substr(n.plain,1,1))||substr(n.plain,2),revision=revision+1
 FROM (SELECT tenant_id t,facility_id f,ward_id w,btrim(regexp_replace(ward_name,'^SYNTHETIC(-DEMO)?[ :]+','')) plain FROM public.ward_units WHERE ward_name ~ '^SYNTHETIC(-DEMO)?[ :]+[^ ]') n
 WHERE tenant_id=n.t AND facility_id=n.f AND ward_id=n.w;
WITH renamed AS (
 UPDATE public.consultation_points SET name_en=regexp_replace(name_en,'^SYNTHETIC(-DEMO)?[ :]+(?=[^ ])',''),name_fr=regexp_replace(name_fr,'^SYNTHETIC(-DEMO)?[ :]+(?=[^ ])',''),
  revision=revision+1,updated_by=current_setting('medicuria.plain_names_actor')::uuid,updated_at=clock_timestamp()
 WHERE name_en ~ '^SYNTHETIC(-DEMO)?[ :]+[^ ]' OR name_fr ~ '^SYNTHETIC(-DEMO)?[ :]+[^ ]' RETURNING tenant_id,facility_id,point_id)
INSERT INTO public.consultation_audit(tenant_id,facility_id,audit_id,subject_id,action,actor_id,reason,occurred_at)
SELECT tenant_id,facility_id,gen_random_uuid(),point_id,'point.renamed',current_setting('medicuria.plain_names_actor')::uuid,'Plain name in place of the set-up marker',clock_timestamp() FROM renamed;
WITH renamed AS (
 UPDATE public.consultation_point_staff s SET display_name=upper(substr(n.plain,1,1))||substr(n.plain,2)
 FROM (SELECT tenant_id t,facility_id f,assignment_id a,regexp_replace(display_name,'^SYNTHETIC(-DEMO)?[ :]+(M[0-9]{2} )*','') plain FROM public.consultation_point_staff WHERE display_name ~ '^SYNTHETIC(-DEMO)?[ :]+[^ ]') n
 WHERE s.tenant_id=n.t AND s.facility_id=n.f AND s.assignment_id=n.a AND n.plain<>'' RETURNING s.tenant_id,s.facility_id,s.assignment_id)
INSERT INTO public.consultation_audit(tenant_id,facility_id,audit_id,subject_id,action,actor_id,reason,occurred_at)
SELECT tenant_id,facility_id,gen_random_uuid(),assignment_id,'staff.renamed',current_setting('medicuria.plain_names_actor')::uuid,'Plain name in place of the set-up marker',clock_timestamp() FROM renamed;
COMMIT;
