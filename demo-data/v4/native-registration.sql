-- OPTIONAL, ONLY for an already migrated Medicuria synthetic CLINICAL database.
-- First load MEDICURIA_500_PATIENTS.sql into that same disposable database.
-- The operator supplies existing scope IDs via SET medicuria.demo_tenant,
-- medicuria.demo_facility and medicuria.demo_actor; this script creates no grants.
-- Native coverage: 500 demographics, 100 UNVERIFIED practitioner directory entries.
-- Contacts, allergies, encounters, prescriptions and other protected aggregates are
-- still fixture records and require their owner services. See IMPORT-COVERAGE.json.
-- Sex is male or female (clinical-core V505). A fixture value that is neither (older archives held 'other' and 'unknown') is
-- imported as not recorded (NULL), never guessed.
BEGIN;
SET LOCAL lock_timeout = '10s';
DO $guard$
DECLARE t uuid; f uuid; a uuid;
BEGIN
 IF current_database() !~* '(^|_)(demo|test|synthetic)(_|$)'
    OR current_setting('medicuria.synthetic_only',true) IS DISTINCT FROM 'yes' THEN
   RAISE EXCEPTION 'Explicit synthetic-only database acknowledgement required'; END IF;
 t := current_setting('medicuria.demo_tenant')::uuid;
 f := current_setting('medicuria.demo_facility')::uuid;
 a := current_setting('medicuria.demo_actor')::uuid;
 IF t IS NULL OR f IS NULL OR a IS NULL OR NOT EXISTS(SELECT 1 FROM public.hospital_facilities WHERE tenant_id=t AND facility_id=f) THEN
   RAISE EXCEPTION 'Existing tenant, facility and seed actor required'; END IF;
 IF (SELECT COUNT(*) FROM medicuria_demo_v4.patients) <> 500 THEN RAISE EXCEPTION 'Full fixture must be imported first'; END IF;
 -- Replaying must never silently preserve another person's or facility's record.
 IF EXISTS(SELECT 1 FROM public.patient_master_index i JOIN medicuria_demo_v4.patients p ON p.id=i.patient_id
   WHERE i.tenant_id=t AND (i.home_facility_id<>f OR i.identity_status<>'PROVISIONAL')) THEN
   RAISE EXCEPTION 'Native patient identity collision or existing record changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.patient_registration_demographics n JOIN medicuria_demo_v4.patients p ON p.id=n.patient_id
   WHERE n.tenant_id=t AND (n.facility_id<>f OR n.legal_name IS DISTINCT FROM p.name OR n.date_of_birth IS DISTINCT FROM p.date_of_birth
     OR n.administrative_sex IS DISTINCT FROM (CASE WHEN p.sex IN ('male','female') THEN p.sex END) OR n.preferred_language IS DISTINCT FROM p.language)) THEN
   RAISE EXCEPTION 'Native demographic collision; existing data preserved'; END IF;
 IF EXISTS(SELECT 1 FROM public.practitioner_registry n JOIN medicuria_demo_v4.practitioners p ON p.id=n.practitioner_id
   JOIN medicuria_demo_v4.employees e ON e.id=p.employee_id WHERE n.tenant_id=t AND n.facility_id=f
   AND (n.display_name IS DISTINCT FROM e.name OR n.profession_code IS DISTINCT FROM upper(p.profession))) THEN
   RAISE EXCEPTION 'Native practitioner collision; existing data preserved'; END IF;
END $guard$;

INSERT INTO public.patient_master_index (tenant_id,patient_id,home_facility_id,identity_status)
SELECT current_setting('medicuria.demo_tenant')::uuid,id,current_setting('medicuria.demo_facility')::uuid,'PROVISIONAL'
FROM medicuria_demo_v4.patients ON CONFLICT DO NOTHING;

INSERT INTO public.patient_registration_demographics
 (tenant_id,patient_id,facility_id,legal_name,date_of_birth,birth_information_status,preferred_language,administrative_sex,recorded_at)
SELECT current_setting('medicuria.demo_tenant')::uuid,id,current_setting('medicuria.demo_facility')::uuid,name,date_of_birth,'KNOWN',language,CASE WHEN sex IN ('male','female') THEN sex END,registered_at
FROM medicuria_demo_v4.patients ON CONFLICT DO NOTHING;

INSERT INTO public.practitioner_registry
 (tenant_id,facility_id,practitioner_id,command_id,display_name,profession_code,recorded_by,recorded_at)
SELECT current_setting('medicuria.demo_tenant')::uuid,current_setting('medicuria.demo_facility')::uuid,p.id,p.id,e.name,upper(p.profession),
 current_setting('medicuria.demo_actor')::uuid,m.snapshot_at
FROM medicuria_demo_v4.practitioners p JOIN medicuria_demo_v4.employees e ON e.id=p.employee_id CROSS JOIN medicuria_demo_v4.dataset_manifest m
ON CONFLICT DO NOTHING;

DO $verify$
BEGIN
 IF (SELECT COUNT(*) FROM public.patient_registration_demographics n JOIN medicuria_demo_v4.patients p ON p.id=n.patient_id
    WHERE n.tenant_id=current_setting('medicuria.demo_tenant')::uuid AND n.facility_id=current_setting('medicuria.demo_facility')::uuid)<>500 THEN
   RAISE EXCEPTION 'Native demographic readback incomplete'; END IF;
 IF (SELECT COUNT(*) FROM public.practitioner_registry n JOIN medicuria_demo_v4.practitioners p ON p.id=n.practitioner_id
    WHERE n.tenant_id=current_setting('medicuria.demo_tenant')::uuid AND n.facility_id=current_setting('medicuria.demo_facility')::uuid)<>100 THEN
   RAISE EXCEPTION 'Native practitioner readback incomplete'; END IF;
END $verify$;
COMMIT;
