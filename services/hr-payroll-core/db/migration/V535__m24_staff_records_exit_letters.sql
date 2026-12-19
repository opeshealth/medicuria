-- M24 V535 (additive): the staff records register (V510) also keeps the drawn exit and HR-office lists that showed
-- "Not connected": retirement files, dismissal and redundancy procedures, desk clearances, exit interviews, letters and
-- attestations, staff data access requests and the offline entry log. Fields and steps are the drawing's (9-hr.html);
-- the service checks them per kind, and the V510 trigger keeps maker-checker, immutability and no deletion for all of them.
-- Final settlements stay in V528 (PayRegisterService) and are not duplicated here.
-- The kind list is widened, never narrowed: whatever kinds the current constraint already allows (including any added by
-- another migration before this one) are kept, and these are added.
BEGIN;
DO $m$
DECLARE c record; kinds text[] := ARRAY['retirement','redundancy','clearances','exit-interviews','letters','data-requests','sync-log'];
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
 -- the offline entry log is not about one person: it joins the kinds that may have no staff member
 kinds := ARRAY['sync-log'];
 FOR c IN SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
          WHERE conrelid='medicuria_hr.staff_records'::regclass AND contype='c'
            AND pg_get_constraintdef(oid) ~ 'staff_id IS NOT NULL'
 LOOP
  FOR lit IN SELECT (regexp_matches(c.def, '''([a-z-]+)''', 'g'))[1] LOOP
   IF NOT lit = ANY(kinds) THEN kinds := kinds || lit; END IF;
  END LOOP;
  EXECUTE format('ALTER TABLE medicuria_hr.staff_records DROP CONSTRAINT %I', c.conname);
 END LOOP;
 EXECUTE format('ALTER TABLE medicuria_hr.staff_records ADD CONSTRAINT staff_records_staff_required CHECK (kind IN (%s) OR staff_id IS NOT NULL)',
   (SELECT string_agg(quote_literal(k), ',' ORDER BY k) FROM unnest(kinds) k));
END $m$;
COMMIT;
