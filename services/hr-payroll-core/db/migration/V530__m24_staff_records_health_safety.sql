-- M24 V530 (additive): the staff records register (V510) also keeps the drawn health, safety and welfare lists that showed
-- "Not connected": missions and per diem, occupational health visits, work accidents, blood exposures and PEP, the safety
-- register, radiation dose readings and welfare entries. Fields and steps are the drawing's (9-hr.html); the service checks
-- them per kind, and the V510 trigger keeps maker-checker, immutability (fields only added to) and no deletion for all of them.
-- Occupational-health kinds (medical, exposures, dosimetry) are confidential: a restrictive row-level policy shows and accepts
-- them only in a session holding m24:confidential_read (medicuria.hr_conf='on', set by the service as for confidential staff
-- in V001), so the rule holds whatever the Java code does.
-- The kind list is widened, never narrowed: whatever kinds the current constraint allows are kept, and these are added.
BEGIN;
DO $m$
DECLARE c record; kinds text[] := ARRAY['missions','medical','accidents','exposures','safety','dosimetry','welfare'];
        lit text;
BEGIN
 FOR c IN SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid='medicuria_hr.staff_records'::regclass AND contype='c'
            AND pg_get_constraintdef(oid) ~ '\(kind\)::text = ANY|kind IN|kind\)::text = ANY'
            AND pg_get_constraintdef(oid) !~ 'staff_id'
 LOOP
  FOR lit IN SELECT (regexp_matches(c.def, '''([a-z-]+)''', 'g'))[1] LOOP
   IF NOT lit = ANY(kinds) THEN kinds := kinds || lit; END IF;
  END LOOP;
  EXECUTE format('ALTER TABLE medicuria_hr.staff_records DROP CONSTRAINT %I', c.conname);
 END LOOP;
 EXECUTE format('ALTER TABLE medicuria_hr.staff_records ADD CONSTRAINT staff_records_kind_check CHECK (kind IN (%s))',
   (SELECT string_agg(quote_literal(k), ',' ORDER BY k) FROM unnest(kinds) k));
END $m$;
-- The person an occupational-health record is about sees it and may raise their own blood exposure (self_staff(), V365);
-- everyone else needs the confidential flag.
CREATE POLICY hr_occupational_health_records ON medicuria_hr.staff_records AS RESTRICTIVE FOR ALL TO medicuria_hr_runtime
 USING (kind NOT IN ('medical','exposures','dosimetry') OR current_setting('medicuria.hr_conf',true)='on'
        OR staff_id IN (SELECT id FROM medicuria_hr.self_staff()))
 WITH CHECK (kind NOT IN ('medical','exposures','dosimetry') OR current_setting('medicuria.hr_conf',true)='on'
        OR (kind='exposures' AND staff_id IN (SELECT id FROM medicuria_hr.self_staff())));
-- The drawing gives the mission expense claim to the person sent: that one step may be theirs. Every decision (order, refuse,
-- pay) stays with someone else, in the service and here.
ALTER TABLE medicuria_hr.staff_records DROP CONSTRAINT staff_record_step_independent;
ALTER TABLE medicuria_hr.staff_records ADD CONSTRAINT staff_record_step_independent
 CHECK(last_actor IS NULL OR last_actor<>requested_by OR (kind='missions' AND last_action='claim'));
-- HR sees fitness only: the visit kind, due date, status and fitness of medical visits, never the clinical note.
CREATE FUNCTION medicuria_hr.medical_fitness(p_staff uuid)
 RETURNS TABLE(id uuid,staff_id uuid,status varchar,visit varchar,due varchar,fitness varchar,created_at timestamptz,version bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $f$
  SELECT r.id,r.staff_id,r.status,(r.fields->>'kind')::varchar,(r.fields->>'due')::varchar,(r.fields->>'fitness')::varchar,r.created_at,r.version
  FROM medicuria_hr.staff_records r
  WHERE r.kind='medical'
   AND r.cell_id=NULLIF(current_setting('medicuria.cell',true),'')::uuid
   AND r.facility_id=NULLIF(current_setting('medicuria.facility',true),'')::uuid
   AND medicuria_hr.session_actor() IS NOT NULL
   AND (p_staff IS NULL OR r.staff_id=p_staff)
  ORDER BY r.created_at DESC,r.id LIMIT 500
$f$;
REVOKE ALL ON FUNCTION medicuria_hr.medical_fitness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION medicuria_hr.medical_fitness(uuid) TO medicuria_hr_runtime;
COMMIT;
